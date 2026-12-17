<?php
declare(strict_types=1);

final class PaymentService
{
    public static function add(PDO $pdo, int $reservationId, array $lines, int $userId): array
    {
        if ($lines === []) {
            throw new InvalidArgumentException('Masukkan minimal satu pembayaran.');
        }
        $pdo->beginTransaction();
        try {
            $reservation = $pdo->prepare('SELECT status FROM reservations WHERE id = :id FOR UPDATE');
            $reservation->execute(['id' => $reservationId]);
            $reservationStatus = $reservation->fetchColumn();
            if ($reservationStatus === false) {
                throw new RuntimeException('Reservasi tidak ditemukan.');
            }
            if (!in_array($reservationStatus, ['booked', 'checked_in'], true)) {
                throw new RuntimeException('Pembayaran tidak dapat dicatat pada reservasi yang sudah selesai atau dibatalkan.');
            }
            $shiftId = ShiftService::openShiftId($pdo, $userId, true);
            $created = [];
            foreach ($lines as $line) {
                $type = (string) ($line['type'] ?? 'payment');
                $method = (string) ($line['method'] ?? '');
                $amount = (int) ($line['amount'] ?? 0);
                if (!in_array($type, ['deposit', 'payment', 'refund'], true) || !in_array($method, ['cash', 'edc'], true) || $amount < 1) {
                    throw new InvalidArgumentException('Jenis, metode, atau nominal pembayaran tidak valid.');
                }
                if ($type === 'refund') {
                    if ($reservationStatus !== 'checked_in') {
                        throw new RuntimeException('Refund sisa deposit hanya dapat dicatat saat tamu sedang menginap.');
                    }
                    $totals = FolioService::totals($pdo, $reservationId);
                    if ($totals['balance'] >= 0 || $amount > abs($totals['balance'])) {
                        throw new InvalidArgumentException('Refund hanya diperbolehkan untuk kelebihan deposit dan tidak boleh melebihi saldo refund.');
                    }
                }
                if ($method === 'edc' && trim((string) ($line['approval'] ?? '')) === '') {
                    throw new InvalidArgumentException('Nomor approval wajib untuk pembayaran EDC.');
                }
                if ($method === 'edc' && !empty($line['last4']) && !preg_match('/^[0-9]{4}$/', (string) $line['last4'])) {
                    throw new InvalidArgumentException('Nomor kartu EDC harus tepat 4 digit.');
                }
                if ($type !== 'refund' && $method === 'cash' && (int) ($line['cash_tendered'] ?? 0) < $amount) {
                    throw new InvalidArgumentException('Uang diterima tidak boleh kurang dari nominal pembayaran.');
                }
                $created[] = self::insertPayment($pdo, [
                    'reservation_id' => $reservationId,
                    'shift_id' => $shiftId,
                    'type' => $type,
                    'method' => $method,
                    'amount' => $amount,
                    'cash_tendered' => $type !== 'refund' && $method === 'cash' ? (int) ($line['cash_tendered'] ?? $amount) : null,
                    'approval' => $line['approval'] ?? null,
                    'last4' => $line['last4'] ?? null,
                    'note' => $line['note'] ?? null,
                    'user_id' => $userId,
                ]);
            }
            $pdo->commit();
            return $created;
        } catch (Throwable $exception) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $exception;
        }
    }

    public static function insertPayment(PDO $pdo, array $data): int
    {
        $number = NumberService::next($pdo, 'PAY');
        $insert = $pdo->prepare(
            'INSERT INTO payments
             (payment_no, reservation_id, shift_id, payment_type, method, amount, cash_tendered, edc_approval_code,
              edc_card_last4, note, received_by)
             VALUES (:number, :reservation, :shift, :type, :method, :amount, :tendered, :approval, :last4, :note, :user)'
        );
        $insert->execute([
            'number' => $number,
            'reservation' => $data['reservation_id'],
            'shift' => $data['shift_id'],
            'type' => $data['type'],
            'method' => $data['method'],
            'amount' => $data['amount'],
            'tendered' => $data['cash_tendered'] ?? null,
            'approval' => $data['approval'] ?? null,
            'last4' => !empty($data['last4']) ? $data['last4'] : null,
            'note' => $data['note'] ?? null,
            'user' => $data['user_id'],
        ]);
        $id = (int) $pdo->lastInsertId();
        audit_log($pdo, 'PAYMENT_ADD', 'payment', $id, $number, null, [
            'type' => $data['type'],
            'method' => $data['method'],
            'amount' => $data['amount'],
        ]);
        return $id;
    }

    public static function void(PDO $pdo, int $paymentId, string $reason, int $userId): void
    {
        if (mb_strlen(trim($reason)) < 5) {
            throw new InvalidArgumentException('Alasan void minimal 5 karakter.');
        }
        $pdo->beginTransaction();
        try {
            $query = $pdo->prepare(
                'SELECT p.*, s.user_id AS shift_user, s.status AS shift_status, r.status AS reservation_status
                 FROM payments p JOIN shifts s ON s.id = p.shift_id
                 JOIN reservations r ON r.id = p.reservation_id
                 WHERE p.id = :payment FOR UPDATE'
            );
            $query->execute(['payment' => $paymentId]);
            $payment = $query->fetch();
            if (!$payment || (int) $payment['is_voided'] || $payment['reservation_status'] === 'checked_out'
                || $payment['shift_status'] !== 'open' || (int) $payment['shift_user'] !== $userId) {
                throw new RuntimeException('Pembayaran hanya dapat di-void pada shift terbuka milik Anda sebelum check-out.');
            }
            $update = $pdo->prepare('UPDATE payments SET is_voided = 1, void_reason = :reason, voided_by = :user, voided_at = NOW() WHERE id = :id');
            $update->execute(['reason' => trim($reason), 'user' => $userId, 'id' => $paymentId]);
            audit_log($pdo, 'PAYMENT_VOID', 'payment', $paymentId, trim($reason), ['amount' => $payment['amount']], null);
            $pdo->commit();
        } catch (Throwable $exception) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $exception;
        }
    }

    public static function cancel(
        PDO $pdo,
        int $reservationId,
        string $reason,
        int $userId,
        bool $noShow = false,
        string $refundMethod = 'cash',
        ?string $approval = null
    ): ?int
    {
        if (trim($reason) === '') {
            throw new InvalidArgumentException('Alasan wajib diisi.');
        }
        $pdo->beginTransaction();
        try {
            $query = $pdo->prepare('SELECT * FROM reservations WHERE id = :id FOR UPDATE');
            $query->execute(['id' => $reservationId]);
            $reservation = $query->fetch();
            $expectedStatus = 'booked';
            $isEligible = $reservation && $reservation['status'] === $expectedStatus;
            if (!$isEligible) {
                throw new RuntimeException('Hanya reservasi booked yang dapat dibatalkan atau ditandai no-show.');
            }
            if ($noShow && $reservation['arrival_date'] >= date('Y-m-d')) {
                throw new RuntimeException('No-show hanya dapat diberikan setelah tanggal kedatangan terlewati.');
            }
            $depositQuery = $pdo->prepare(
                "SELECT COALESCE(SUM(amount), 0) FROM payments
                 WHERE reservation_id = :reservation AND payment_type = 'deposit' AND is_voided = 0"
            );
            $depositQuery->execute(['reservation' => $reservationId]);
            $deposit = (int) $depositQuery->fetchColumn();
            $profile = $pdo->query('SELECT cancel_refund_percent, noshow_refund_percent FROM hotel_profile WHERE id = 1')->fetch();
            $percent = $noShow ? (int) $profile['noshow_refund_percent'] : (int) $profile['cancel_refund_percent'];
            $refund = (int) round($deposit * $percent / 100, 0, PHP_ROUND_HALF_UP);
            $forfeited = $deposit - $refund;
            if ($refund > 0) {
                if (!in_array($refundMethod, ['cash', 'edc'], true) || ($refundMethod === 'edc' && trim((string) $approval) === '')) {
                    throw new InvalidArgumentException('Pilih metode refund yang valid; kode approval wajib untuk EDC.');
                }
                $shiftId = ShiftService::openShiftId($pdo, $userId, true);
                self::insertPayment($pdo, [
                    'reservation_id' => $reservationId,
                    'shift_id' => $shiftId,
                    'type' => 'refund',
                    'method' => $refundMethod,
                    'amount' => $refund,
                    'cash_tendered' => null,
                    'approval' => $approval,
                    'note' => $noShow ? 'Refund no-show ' . $percent . '%' : 'Refund pembatalan ' . $percent . '%',
                    'user_id' => $userId,
                ]);
            }
            $status = $noShow ? 'no_show' : 'cancelled';
            $update = $pdo->prepare(
                'UPDATE reservations SET status = :status, forfeited_amount = :forfeited, cancel_reason = :reason,
                 cancelled_at = NOW(), cancelled_by = :user WHERE id = :id'
            );
            $update->execute([
                'status' => $status, 'forfeited' => $forfeited, 'reason' => trim($reason),
                'user' => $userId, 'id' => $reservationId,
            ]);
            audit_log($pdo, $noShow ? 'RESERVATION_NO_SHOW' : 'RESERVATION_CANCEL', 'reservation', $reservationId, trim($reason), ['status' => 'booked'], [
                'status' => $status, 'refund' => $refund, 'forfeited' => $forfeited,
            ]);
            $pdo->commit();
            return $refund > 0 ? $refund : null;
        } catch (Throwable $exception) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $exception;
        }
    }

    public static function checkout(PDO $pdo, int $reservationId, int $userId): int
    {
        $pdo->beginTransaction();
        try {
            $query = $pdo->prepare("SELECT * FROM reservations WHERE id = :id FOR UPDATE");
            $query->execute(['id' => $reservationId]);
            $reservation = $query->fetch();
            if (!$reservation || $reservation['status'] !== 'checked_in') {
                throw new RuntimeException('Reservasi tidak dapat di-check-out.');
            }
            $totals = FolioService::totals($pdo, $reservationId);
            if ($totals['balance'] !== 0) {
                throw new RuntimeException('Saldo harus Rp 0 sebelum check-out.');
            }
            $rooms = $pdo->prepare(
                'SELECT rr.id, rr.room_id, r.room_type_id FROM reservation_rooms rr
                 JOIN rooms r ON r.id = rr.room_id WHERE rr.reservation_id = :reservation FOR UPDATE'
            );
            $rooms->execute(['reservation' => $reservationId]);
            $lines = $rooms->fetchAll();
            foreach ($lines as $line) {
                $pdo->prepare("UPDATE rooms SET status = 'dirty' WHERE id = :id AND status = 'occupied'")
                    ->execute(['id' => $line['room_id']]);
                $standards = $pdo->prepare(
                    "SELECT a.item_id, a.qty_per_checkout FROM amenity_standards a
                     JOIN inventory_items i ON i.id = a.item_id
                     WHERE a.room_type_id = :type AND i.is_active = 1 AND i.kind = 'amenity'"
                );
                $standards->execute(['type' => $line['room_type_id']]);
                foreach ($standards->fetchAll() as $standard) {
                    $qty = (int) $standard['qty_per_checkout'];
                    $pdo->prepare('UPDATE inventory_items SET central_stock = central_stock - :qty WHERE id = :item')
                        ->execute(['qty' => $qty, 'item' => $standard['item_id']]);
                    $pdo->prepare(
                        "INSERT INTO stock_movements (item_id, movement_type, central_delta, reservation_id, note, created_by)
                         VALUES (:item, 'amenity_usage', :delta, :reservation, 'Pemakaian amenities saat check-out', :user)"
                    )->execute([
                        'item' => $standard['item_id'], 'delta' => -$qty,
                        'reservation' => $reservationId, 'user' => $userId,
                    ]);
                }
            }
            $invoiceNo = NumberService::next($pdo, 'INV');
            $insert = $pdo->prepare(
                'INSERT INTO invoices (invoice_no, reservation_id, room_total, charges_total, grand_total, issued_by)
                 VALUES (:number, :reservation, :room, :charges, :grand, :user)'
            );
            $insert->execute([
                'number' => $invoiceNo, 'reservation' => $reservationId, 'room' => $totals['room_total'],
                'charges' => $totals['charges_total'], 'grand' => $totals['grand_total'], 'user' => $userId,
            ]);
            $invoiceId = (int) $pdo->lastInsertId();
            $pdo->prepare("UPDATE reservations SET status = 'checked_out', checked_out_at = NOW(), checked_out_by = :user WHERE id = :id")
                ->execute(['user' => $userId, 'id' => $reservationId]);
            audit_log($pdo, 'CHECK_OUT', 'reservation', $reservationId, 'Check-out selesai');
            $pdo->commit();
            return $invoiceId;
        } catch (Throwable $exception) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $exception;
        }
    }
}
