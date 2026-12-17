<?php
declare(strict_types=1);

final class FolioService
{
    public static function totals(PDO $pdo, int $reservationId): array
    {
        $statement = $pdo->prepare(
            "SELECT
                COALESCE((SELECT SUM(rate) FROM stay_nights sn
                          JOIN reservation_rooms rr ON rr.id = sn.reservation_room_id
                          WHERE rr.reservation_id = :room_reservation), 0) AS room_total,
                COALESCE((SELECT SUM(amount) FROM charges WHERE reservation_id = :charge_reservation AND is_voided = 0), 0) AS charges_total,
                COALESCE((SELECT SUM(CASE WHEN payment_type = 'refund' THEN -amount ELSE amount END)
                          FROM payments WHERE reservation_id = :payment_reservation AND is_voided = 0), 0) AS paid_total"
        );
        $statement->execute([
            'room_reservation' => $reservationId,
            'charge_reservation' => $reservationId,
            'payment_reservation' => $reservationId,
        ]);
        $totals = $statement->fetch();
        $totals['grand_total'] = (int) $totals['room_total'] + (int) $totals['charges_total'];
        $totals['balance'] = $totals['grand_total'] - (int) $totals['paid_total'];
        return array_map('intval', $totals);
    }

    public static function addCharge(PDO $pdo, array $input, int $userId): int
    {
        $pdo->beginTransaction();
        try {
            $res = $pdo->prepare("SELECT status FROM reservations WHERE id = :id FOR UPDATE");
            $res->execute(['id' => $input['reservation_id']]);
            if ($res->fetchColumn() !== 'checked_in') {
                throw new RuntimeException('Layanan hanya dapat ditambahkan saat tamu sedang menginap.');
            }
            $serviceQuery = $pdo->prepare('SELECT * FROM services WHERE id = :id AND is_active = 1');
            $serviceQuery->execute(['id' => $input['service_id']]);
            $service = $serviceQuery->fetch();
            if (!$service) {
                throw new RuntimeException('Layanan tidak aktif atau tidak ditemukan.');
            }
            if ($service['category'] === 'minibar') {
                $itemQuery = $pdo->prepare("SELECT kind, is_active FROM inventory_items WHERE id = :id");
                $itemQuery->execute(['id' => $service['inventory_item_id']]);
                $item = $itemQuery->fetch();
                if (!$item || $item['kind'] !== 'minibar' || (int) $item['is_active'] !== 1) {
                    throw new RuntimeException('Item persediaan minibar tidak aktif atau tidak valid.');
                }
            }
            $quantity = (int) $input['qty'];
            $price = (int) ($service['is_open_price'] ? $input['unit_price'] : $service['price']);
            if ($quantity < 1 || $price < 0 || ($service['is_open_price'] && $price < 1)) {
                throw new InvalidArgumentException('Jumlah atau harga tidak valid.');
            }
            $description = $service['name'];
            if ($service['is_open_price']) {
                if (trim((string) $input['description']) === '') {
                    throw new InvalidArgumentException('Keterangan wajib untuk layanan harga terbuka.');
                }
                $description .= ': ' . trim((string) $input['description']);
            }
            $roomId = $service['category'] === 'minibar' ? (int) $input['room_id'] : null;
            if ($service['category'] === 'minibar' && (!$roomId || !$service['inventory_item_id'])) {
                throw new InvalidArgumentException('Layanan minibar harus memiliki kamar dan item persediaan.');
            }
            $reservationRoomId = $input['reservation_room_id'] ?: null;
            if ($service['category'] === 'minibar') {
                $roomLine = $pdo->prepare(
                    'SELECT id FROM reservation_rooms WHERE reservation_id = :reservation AND room_id = :room'
                );
                $roomLine->execute(['reservation' => $input['reservation_id'], 'room' => $roomId]);
                $reservationRoomId = $roomLine->fetchColumn();
                if ($reservationRoomId === false) {
                    throw new InvalidArgumentException('Kamar minibar tidak termasuk dalam reservasi ini.');
                }
            }
            $insert = $pdo->prepare(
                'INSERT INTO charges
                 (reservation_id, reservation_room_id, room_id, service_id, category, description, qty, unit_price, amount, created_by)
                 VALUES (:reservation, :line, :room, :service, :category, :description, :qty, :price, :amount, :user)'
            );
            $insert->execute([
                'reservation' => $input['reservation_id'],
                'line' => $reservationRoomId,
                'room' => $roomId,
                'service' => $service['id'],
                'category' => $service['category'],
                'description' => $description,
                'qty' => $quantity,
                'price' => $price,
                'amount' => $quantity * $price,
                'user' => $userId,
            ]);
            $chargeId = (int) $pdo->lastInsertId();
            if ($service['category'] === 'minibar') {
                $itemId = (int) $service['inventory_item_id'];
                $stock = $pdo->prepare('SELECT qty FROM room_minibar_stock WHERE room_id = :room AND item_id = :item FOR UPDATE');
                $stock->execute(['room' => $roomId, 'item' => $itemId]);
                if ($stock->fetchColumn() === false) {
                    $pdo->prepare('INSERT INTO room_minibar_stock (room_id, item_id, qty) VALUES (:room, :item, 0)')
                        ->execute(['room' => $roomId, 'item' => $itemId]);
                }
                $pdo->prepare('UPDATE room_minibar_stock SET qty = qty - :qty WHERE room_id = :room AND item_id = :item')
                    ->execute(['qty' => $quantity, 'room' => $roomId, 'item' => $itemId]);
                $pdo->prepare(
                    "INSERT INTO stock_movements (item_id, room_id, movement_type, room_delta, reservation_id, charge_id, note, created_by)
                     VALUES (:item, :room, 'minibar_usage', :delta, :reservation, :charge, :note, :user)"
                )->execute([
                    'item' => $itemId, 'room' => $roomId, 'delta' => -$quantity,
                    'reservation' => $input['reservation_id'], 'charge' => $chargeId,
                    'note' => $description, 'user' => $userId,
                ]);
            }
            audit_log($pdo, 'CHARGE_ADD', 'charge', $chargeId, $description, null, ['amount' => $quantity * $price]);
            $pdo->commit();
            return $chargeId;
        } catch (Throwable $exception) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $exception;
        }
    }

    public static function voidCharge(PDO $pdo, int $chargeId, string $reason, int $userId): void
    {
        if (mb_strlen(trim($reason)) < 5) {
            throw new InvalidArgumentException('Alasan void minimal 5 karakter.');
        }
        $pdo->beginTransaction();
        try {
            $query = $pdo->prepare(
                'SELECT c.*, r.status AS reservation_status, s.inventory_item_id
                 FROM charges c JOIN reservations r ON r.id = c.reservation_id
                 JOIN services s ON s.id = c.service_id WHERE c.id = :id FOR UPDATE'
            );
            $query->execute(['id' => $chargeId]);
            $charge = $query->fetch();
            if (!$charge || (int) $charge['is_voided'] || $charge['reservation_status'] !== 'checked_in') {
                throw new RuntimeException('Charge ini tidak dapat di-void.');
            }
            $update = $pdo->prepare('UPDATE charges SET is_voided = 1, void_reason = :reason, voided_by = :user, voided_at = NOW() WHERE id = :id');
            $update->execute(['reason' => trim($reason), 'user' => $userId, 'id' => $chargeId]);
            if ($charge['category'] === 'minibar') {
                $item = (int) $charge['inventory_item_id'];
                $pdo->prepare('UPDATE room_minibar_stock SET qty = qty + :qty WHERE room_id = :room AND item_id = :item')
                    ->execute(['qty' => $charge['qty'], 'room' => $charge['room_id'], 'item' => $item]);
                $pdo->prepare(
                    "INSERT INTO stock_movements (item_id, room_id, movement_type, room_delta, reservation_id, charge_id, note, created_by)
                     VALUES (:item, :room, 'adjustment_room', :delta, :reservation, :charge, :note, :user)"
                )->execute([
                    'item' => $item, 'room' => $charge['room_id'], 'delta' => $charge['qty'],
                    'reservation' => $charge['reservation_id'], 'charge' => $chargeId,
                    'note' => 'Pembalikan void charge minibar', 'user' => $userId,
                ]);
            }
            audit_log($pdo, 'CHARGE_VOID', 'charge', $chargeId, trim($reason), ['amount' => $charge['amount']], null);
            $pdo->commit();
        } catch (Throwable $exception) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $exception;
        }
    }
}
