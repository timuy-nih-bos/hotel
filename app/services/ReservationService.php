<?php
declare(strict_types=1);

final class ReservationService
{
    public static function create(PDO $pdo, array $input, int $userId): int
    {
        $arrival = new DateTimeImmutable($input['arrival_date']);
        $departure = new DateTimeImmutable($input['departure_date']);
        if ($arrival < new DateTimeImmutable('today') || $departure <= $arrival || $arrival->diff($departure)->days > 30) {
            throw new InvalidArgumentException('Tanggal reservasi harus mulai hari ini atau sesudahnya dan berdurasi 1–30 malam.');
        }
        $source = $input['source'];
        if (!in_array($source, ['walk_in', 'phone'], true)) {
            throw new InvalidArgumentException('Sumber reservasi tidak valid.');
        }
        if ($source === 'walk_in' && $arrival->format('Y-m-d') !== date('Y-m-d')) {
            throw new InvalidArgumentException('Reservasi walk-in harus dimulai hari ini.');
        }
        if ((int) $input['guest_count'] < 1 || (int) $input['guest_count'] > 10) {
            throw new InvalidArgumentException('Jumlah tamu harus antara 1 sampai 10 orang.');
        }
        if (!isset($input['rooms']) || !is_array($input['rooms']) || $input['rooms'] === []) {
            throw new InvalidArgumentException('Pilih minimal satu kamar atau tipe kamar.');
        }

        $pdo->beginTransaction();
        try {
            $guestQuery = $pdo->prepare('SELECT id FROM guests WHERE phone = :phone ORDER BY id LIMIT 1 FOR UPDATE');
            $guestQuery->execute(['phone' => $input['phone']]);
            $guestId = $guestQuery->fetchColumn();
            if ($guestId === false) {
                $guestInsert = $pdo->prepare('INSERT INTO guests (full_name, phone, address) VALUES (:name, :phone, :address)');
                $guestInsert->execute(['name' => $input['full_name'], 'phone' => $input['phone'], 'address' => $input['address']]);
                $guestId = (int) $pdo->lastInsertId();
            } else {
                $guestId = (int) $guestId;
                $guestUpdate = $pdo->prepare('UPDATE guests SET full_name = :name, address = :address WHERE id = :id');
                $guestUpdate->execute(['name' => $input['full_name'], 'address' => $input['address'], 'id' => $guestId]);
            }

            $reservationNo = NumberService::next($pdo, 'RSV');
            $status = $source === 'walk_in' ? 'checked_in' : 'booked';
            $reservation = $pdo->prepare(
                'INSERT INTO reservations
                 (reservation_no, guest_id, source, status, arrival_date, departure_date, guest_count, notes, created_by, checked_in_at, checked_in_by)
                 VALUES (:number, :guest, :source, :status, :arrival, :departure, :guests, :notes, :user, :checked_in_at, :checked_in_by)'
            );
            $reservation->execute([
                'number' => $reservationNo,
                'guest' => $guestId,
                'source' => $source,
                'status' => $status,
                'arrival' => $arrival->format('Y-m-d'),
                'departure' => $departure->format('Y-m-d'),
                'guests' => $input['guest_count'],
                'notes' => $input['notes'] !== '' ? $input['notes'] : null,
                'user' => $userId,
                'checked_in_at' => $source === 'walk_in' ? date('Y-m-d H:i:s') : null,
                'checked_in_by' => $source === 'walk_in' ? $userId : null,
            ]);
            $reservationId = (int) $pdo->lastInsertId();

            $roomLine = $pdo->prepare('INSERT INTO reservation_rooms (reservation_id, room_type_id, room_id) VALUES (:reservation, :type, :room)');
            $lockRoom = $pdo->prepare(
                "SELECT id, room_type_id FROM rooms WHERE id = :id AND is_active = 1 AND status = 'available' FOR UPDATE"
            );
            $occupyRoom = $pdo->prepare("UPDATE rooms SET status = 'occupied' WHERE id = :id AND status = 'available'");
            $nightInsert = $pdo->prepare(
                'INSERT INTO stay_nights (reservation_room_id, night_date, room_id, rate, rate_basis)
                 VALUES (:reservation_room, :night, :room, :rate, :basis)'
            );
            $guestCount = 0;
            foreach ($input['rooms'] as $line) {
                $typeId = (int) $line['room_type_id'];
                $quantity = (int) ($line['quantity'] ?? 1);
                if ($quantity < 1 || $quantity > 50) {
                    throw new InvalidArgumentException('Jumlah kamar tidak valid.');
                }
                $typeQuery = $pdo->prepare('SELECT base_rate FROM room_types WHERE id = :id AND is_active = 1');
                $typeQuery->execute(['id' => $typeId]);
                if ((int) $typeQuery->fetchColumn() < 1) {
                    throw new RuntimeException('Tipe kamar tidak aktif atau belum memiliki tarif.');
                }
                for ($i = 0; $i < $quantity; $i++) {
                    $roomId = $source === 'walk_in' ? (int) ($line['room_ids'][$i] ?? 0) : null;
                    if ($source === 'walk_in') {
                        $lockRoom->execute(['id' => $roomId]);
                        $room = $lockRoom->fetch();
                        if (!$room || (int) $room['room_type_id'] !== $typeId) {
                            throw new RuntimeException('Kamar sudah terisi atau tipenya tidak sesuai. Reservasi tidak disimpan.');
                        }
                    }
                    $roomLine->execute(['reservation' => $reservationId, 'type' => $typeId, 'room' => $roomId]);
                    $reservationRoomId = (int) $pdo->lastInsertId();
                    $guestCount++;
                    if ($roomId !== null) {
                        $occupyRoom->execute(['id' => $roomId]);
                        if ($occupyRoom->rowCount() !== 1) {
                            throw new RuntimeException('Kamar sudah diambil pengguna lain. Reservasi tidak disimpan.');
                        }
                        foreach (RateService::nights($pdo, $typeId, $arrival->format('Y-m-d'), $departure->format('Y-m-d')) as $night) {
                            $nightInsert->execute([
                                'reservation_room' => $reservationRoomId,
                                'night' => $night['date'],
                                'room' => $roomId,
                                'rate' => $night['rate'],
                                'basis' => $night['basis'],
                            ]);
                        }
                    }
                }
            }
            $updateGuests = $pdo->prepare('UPDATE reservations SET guest_count = :count WHERE id = :id');
            $updateGuests->execute(['count' => max(1, (int) $input['guest_count']), 'id' => $reservationId]);
            audit_log($pdo, 'RESERVATION_CREATE', 'reservation', $reservationId, 'Reservasi ' . $reservationNo . ' dibuat', null, [
                'source' => $source,
                'status' => $status,
                'rooms' => $guestCount,
            ]);
            if ($source === 'walk_in') {
                audit_log($pdo, 'CHECK_IN', 'reservation', $reservationId, 'Walk-in langsung check-in');
            }
            $pdo->commit();
            return $reservationId;
        } catch (Throwable $exception) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $exception;
        }
    }

    public static function checkIn(PDO $pdo, int $reservationId, array $roomAssignments, int $userId): void
    {
        $pdo->beginTransaction();
        try {
            $query = $pdo->prepare('SELECT * FROM reservations WHERE id = :id FOR UPDATE');
            $query->execute(['id' => $reservationId]);
            $reservation = $query->fetch();
            if (!$reservation || $reservation['status'] !== 'booked' || $reservation['arrival_date'] !== date('Y-m-d')) {
                throw new RuntimeException('Reservasi tidak dapat check-in pada tanggal ini.');
            }
            $linesQuery = $pdo->prepare('SELECT * FROM reservation_rooms WHERE reservation_id = :id ORDER BY id FOR UPDATE');
            $linesQuery->execute(['id' => $reservationId]);
            $lines = $linesQuery->fetchAll();
            if (count($roomAssignments) !== count($lines)) {
                throw new InvalidArgumentException('Pilih satu kamar untuk setiap baris reservasi.');
            }

            $roomQuery = $pdo->prepare(
                "SELECT id, room_type_id FROM rooms WHERE id = :id AND is_active = 1 AND status = 'available' FOR UPDATE"
            );
            $assign = $pdo->prepare('UPDATE reservation_rooms SET room_id = :room WHERE id = :line');
            $occupy = $pdo->prepare("UPDATE rooms SET status = 'occupied' WHERE id = :id AND status = 'available'");
            $nightInsert = $pdo->prepare(
                'INSERT INTO stay_nights (reservation_room_id, night_date, room_id, rate, rate_basis)
                 VALUES (:line, :night, :room, :rate, :basis)'
            );
            foreach ($lines as $index => $line) {
                $roomId = (int) ($roomAssignments[$index] ?? 0);
                $roomQuery->execute(['id' => $roomId]);
                $room = $roomQuery->fetch();
                if (!$room || (int) $room['room_type_id'] !== (int) $line['room_type_id']) {
                    throw new RuntimeException('Kamar tidak tersedia atau tipenya tidak sesuai.');
                }
                $assign->execute(['room' => $roomId, 'line' => $line['id']]);
                $occupy->execute(['id' => $roomId]);
                if ($occupy->rowCount() !== 1) {
                    throw new RuntimeException('Kamar sudah diambil pengguna lain.');
                }
                foreach (RateService::nights($pdo, (int) $line['room_type_id'], $reservation['arrival_date'], $reservation['departure_date']) as $night) {
                    $nightInsert->execute([
                        'line' => $line['id'],
                        'night' => $night['date'],
                        'room' => $roomId,
                        'rate' => $night['rate'],
                        'basis' => $night['basis'],
                    ]);
                }
            }
            $update = $pdo->prepare(
                "UPDATE reservations SET status = 'checked_in', checked_in_at = NOW(), checked_in_by = :user WHERE id = :id"
            );
            $update->execute(['user' => $userId, 'id' => $reservationId]);
            audit_log($pdo, 'CHECK_IN', 'reservation', $reservationId, 'Check-in reservasi');
            $pdo->commit();
        } catch (Throwable $exception) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $exception;
        }
    }

    public static function moveRoom(PDO $pdo, int $reservationId, int $reservationRoomId, int $toRoomId, string $reason, int $userId): void
    {
        if (trim($reason) === '') {
            throw new InvalidArgumentException('Alasan pindah kamar wajib diisi.');
        }
        $pdo->beginTransaction();
        try {
            $reservationQuery = $pdo->prepare('SELECT status FROM reservations WHERE id = :id FOR UPDATE');
            $reservationQuery->execute(['id' => $reservationId]);
            if ($reservationQuery->fetchColumn() !== 'checked_in') {
                throw new RuntimeException('Pindah kamar hanya dapat dilakukan saat tamu sedang menginap.');
            }
            $lineQuery = $pdo->prepare(
                'SELECT rr.id, rr.room_id, r.room_type_id AS current_type
                 FROM reservation_rooms rr JOIN rooms r ON r.id = rr.room_id
                 WHERE rr.id = :line AND rr.reservation_id = :reservation FOR UPDATE'
            );
            $lineQuery->execute(['line' => $reservationRoomId, 'reservation' => $reservationId]);
            $line = $lineQuery->fetch();
            if (!$line || (int) $line['room_id'] === $toRoomId) {
                throw new InvalidArgumentException('Baris reservasi atau kamar tujuan tidak valid.');
            }
            $destinationQuery = $pdo->prepare(
                "SELECT id, room_type_id FROM rooms WHERE id = :room AND is_active = 1 AND status = 'available' FOR UPDATE"
            );
            $destinationQuery->execute(['room' => $toRoomId]);
            $destination = $destinationQuery->fetch();
            if (!$destination) {
                throw new RuntimeException('Kamar tujuan tidak tersedia.');
            }

            $today = date('Y-m-d');
            $nightQuery = $pdo->prepare(
                'SELECT id, night_date FROM stay_nights
                 WHERE reservation_room_id = :line AND night_date >= :today ORDER BY night_date FOR UPDATE'
            );
            $nightQuery->execute(['line' => $reservationRoomId, 'today' => $today]);
            $nightUpdate = $pdo->prepare(
                'UPDATE stay_nights SET room_id = :room, rate = :rate, rate_basis = :basis WHERE id = :id'
            );
            $futureNights = $nightQuery->fetchAll();
            $capacityQuery = $pdo->prepare(
                "SELECT COUNT(*) FROM reservation_rooms rr
                 JOIN reservations r ON r.id = rr.reservation_id
                 LEFT JOIN rooms current_room ON current_room.id = rr.room_id
                 WHERE r.status IN ('booked', 'checked_in')
                   AND ((r.id <> :other_reservation) OR (r.id = :same_reservation AND rr.id <> :other_line))
                   AND r.arrival_date <= :night_arrival AND r.departure_date > :night_departure
                   AND (CASE WHEN r.status = 'checked_in' THEN current_room.room_type_id ELSE rr.room_type_id END) = :type"
            );
            $capacityTotalQuery = $pdo->prepare('SELECT COUNT(*) FROM rooms WHERE is_active = 1 AND room_type_id = :type');
            foreach ($futureNights as $night) {
                $capacityQuery->execute([
                    'other_reservation' => $reservationId, 'same_reservation' => $reservationId,
                    'other_line' => $reservationRoomId, 'night_arrival' => $night['night_date'],
                    'night_departure' => $night['night_date'], 'type' => $destination['room_type_id'],
                ]);
                $capacityTotalQuery->execute(['type' => $destination['room_type_id']]);
                if ((int) $capacityQuery->fetchColumn() >= (int) $capacityTotalQuery->fetchColumn()) {
                    throw new RuntimeException('Kapasitas tipe kamar tujuan tidak tersedia untuk ' . $night['night_date'] . '.');
                }
                $rate = RateService::nightly($pdo, (int) $destination['room_type_id'], $night['night_date']);
                $nightUpdate->execute([
                    'room' => $toRoomId, 'rate' => $rate['rate'], 'basis' => $rate['basis'], 'id' => $night['id'],
                ]);
            }
            $release = $pdo->prepare("UPDATE rooms SET status = 'dirty' WHERE id = :room AND status = 'occupied'");
            $release->execute(['room' => $line['room_id']]);
            if ($release->rowCount() !== 1) {
                throw new RuntimeException('Status kamar asal tidak sesuai dengan data menginap.');
            }
            $occupy = $pdo->prepare("UPDATE rooms SET status = 'occupied' WHERE id = :room AND status = 'available'");
            $occupy->execute(['room' => $toRoomId]);
            if ($occupy->rowCount() !== 1) {
                throw new RuntimeException('Kamar tujuan tidak lagi tersedia.');
            }
            $pdo->prepare('UPDATE reservation_rooms SET room_id = :room WHERE id = :line')
                ->execute(['room' => $toRoomId, 'line' => $reservationRoomId]);
            $move = $pdo->prepare(
                'INSERT INTO room_moves (reservation_room_id, from_room_id, to_room_id, reason, moved_by)
                 VALUES (:line, :from_room, :to_room, :reason, :user)'
            );
            $move->execute([
                'line' => $reservationRoomId, 'from_room' => $line['room_id'],
                'to_room' => $toRoomId, 'reason' => trim($reason), 'user' => $userId,
            ]);
            $moveId = (int) $pdo->lastInsertId();
            audit_log($pdo, 'ROOM_MOVE', 'room_move', $moveId, trim($reason), [
                'room_id' => $line['room_id'], 'room_type_id' => $line['current_type'],
            ], ['room_id' => $toRoomId, 'room_type_id' => $destination['room_type_id']]);
            $pdo->commit();
        } catch (Throwable $exception) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $exception;
        }
    }

    public static function extend(PDO $pdo, int $reservationId, string $newDeparture, int $userId): void
    {
        $newDate = DateTimeImmutable::createFromFormat('!Y-m-d', $newDeparture);
        if (!$newDate || $newDate->format('Y-m-d') !== $newDeparture) {
            throw new InvalidArgumentException('Tanggal keberangkatan baru tidak valid.');
        }
        $pdo->beginTransaction();
        try {
            $reservationQuery = $pdo->prepare('SELECT * FROM reservations WHERE id = :id FOR UPDATE');
            $reservationQuery->execute(['id' => $reservationId]);
            $reservation = $reservationQuery->fetch();
            if (!$reservation || $reservation['status'] !== 'checked_in') {
                throw new RuntimeException('Perpanjangan hanya dapat dilakukan saat tamu sedang menginap.');
            }
            if ($newDeparture <= $reservation['departure_date']) {
                throw new InvalidArgumentException('Tanggal keluar baru harus lebih akhir dari tanggal sebelumnya.');
            }
            if ((new DateTimeImmutable($reservation['arrival_date']))->diff($newDate)->days > 30) {
                throw new InvalidArgumentException('Masa inap maksimal 30 malam.');
            }
            $linesQuery = $pdo->prepare(
                'SELECT rr.id, rr.room_id, r.room_type_id
                 FROM reservation_rooms rr JOIN rooms r ON r.id = rr.room_id
                 WHERE rr.reservation_id = :reservation ORDER BY rr.id FOR UPDATE'
            );
            $linesQuery->execute(['reservation' => $reservationId]);
            $lines = $linesQuery->fetchAll();
            $capacityQuery = $pdo->prepare(
                "SELECT COUNT(*) FROM reservation_rooms rr
                 JOIN reservations r ON r.id = rr.reservation_id
                 LEFT JOIN rooms current_room ON current_room.id = rr.room_id
                 WHERE r.status IN ('booked', 'checked_in')
                   AND ((r.id <> :other_reservation) OR (r.id = :same_reservation AND rr.id <> :other_line))
                   AND r.arrival_date <= :night_arrival
                   AND (r.departure_date > :night_departure
                        OR (r.id = :extended_reservation AND :extended_departure > :night_end))
                   AND (CASE WHEN r.status = 'checked_in' THEN current_room.room_type_id ELSE rr.room_type_id END) = :type"
            );
            $capacityTotalQuery = $pdo->prepare('SELECT COUNT(*) FROM rooms WHERE is_active = 1 AND room_type_id = :type');
            $insert = $pdo->prepare(
                'INSERT INTO stay_nights (reservation_room_id, night_date, room_id, rate, rate_basis)
                 VALUES (:line, :night, :room, :rate, :basis)'
            );
            foreach ($lines as $line) {
                $newNights = RateService::nights(
                    $pdo,
                    (int) $line['room_type_id'],
                    $reservation['departure_date'],
                    $newDeparture
                );
                foreach ($newNights as $night) {
                    $capacityQuery->execute([
                        'other_reservation' => $reservationId, 'same_reservation' => $reservationId,
                        'other_line' => $line['id'], 'night_arrival' => $night['date'],
                        'night_departure' => $night['date'], 'extended_reservation' => $reservationId,
                        'extended_departure' => $newDeparture, 'night_end' => $night['date'],
                        'type' => $line['room_type_id'],
                    ]);
                    $capacityTotalQuery->execute(['type' => $line['room_type_id']]);
                    if ((int) $capacityQuery->fetchColumn() >= (int) $capacityTotalQuery->fetchColumn()) {
                        throw new RuntimeException('Kapasitas tipe kamar tidak tersedia untuk ' . $night['date'] . '.');
                    }
                    $insert->execute([
                        'line' => $line['id'], 'night' => $night['date'], 'room' => $line['room_id'],
                        'rate' => $night['rate'], 'basis' => $night['basis'],
                    ]);
                }
            }
            $pdo->prepare('UPDATE reservations SET departure_date = :departure WHERE id = :id')
                ->execute(['departure' => $newDeparture, 'id' => $reservationId]);
            audit_log($pdo, 'EXTEND_STAY', 'reservation', $reservationId, 'Tanggal menginap diperpanjang', [
                'departure_date' => $reservation['departure_date'],
            ], ['departure_date' => $newDeparture]);
            $pdo->commit();
        } catch (Throwable $exception) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $exception;
        }
    }
}
