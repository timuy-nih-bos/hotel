<?php
declare(strict_types=1);

final class ShiftService
{
    public static function openShiftId(PDO $pdo, int $userId, bool $lock = false): int
    {
        $query = $pdo->prepare("SELECT id FROM shifts WHERE user_id = :user AND status = 'open' LIMIT 1" . ($lock ? ' FOR UPDATE' : ''));
        $query->execute(['user' => $userId]);
        $shiftId = $query->fetchColumn();
        if ($shiftId === false) {
            throw new RuntimeException('Buka shift terlebih dahulu untuk transaksi uang.');
        }
        return (int) $shiftId;
    }

    public static function open(PDO $pdo, int $userId, int $openingCash): int
    {
        if ($openingCash < 0) {
            throw new InvalidArgumentException('Kas awal tidak boleh negatif.');
        }
        $pdo->beginTransaction();
        try {
            $pdo->prepare('SELECT id FROM users WHERE id = :id FOR UPDATE')->execute(['id' => $userId]);
            $existing = $pdo->prepare("SELECT id FROM shifts WHERE user_id = :user AND status = 'open' FOR UPDATE");
            $existing->execute(['user' => $userId]);
            if ($existing->fetchColumn() !== false) {
                throw new RuntimeException('Anda masih memiliki shift yang terbuka.');
            }
            $insert = $pdo->prepare("INSERT INTO shifts (user_id, status, opening_cash) VALUES (:user, 'open', :cash)");
            $insert->execute(['user' => $userId, 'cash' => $openingCash]);
            $id = (int) $pdo->lastInsertId();
            audit_log($pdo, 'SHIFT_OPEN', 'shift', $id, 'Shift dibuka', null, ['opening_cash' => $openingCash]);
            $pdo->commit();
            return $id;
        } catch (Throwable $exception) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $exception;
        }
    }

    public static function summary(PDO $pdo, int $shiftId): array
    {
        $query = $pdo->prepare(
            "SELECT s.*,
                COALESCE(SUM(CASE WHEN p.method = 'cash' AND p.payment_type IN ('deposit','payment') AND p.is_voided = 0 THEN p.amount ELSE 0 END), 0) AS cash_in,
                COALESCE(SUM(CASE WHEN p.method = 'cash' AND p.payment_type = 'refund' AND p.is_voided = 0 THEN p.amount ELSE 0 END), 0) AS cash_refund,
                COALESCE(SUM(CASE WHEN p.method = 'edc' AND p.is_voided = 0 THEN p.amount ELSE 0 END), 0) AS edc_total
             FROM shifts s LEFT JOIN payments p ON p.shift_id = s.id
             WHERE s.id = :shift GROUP BY s.id"
        );
        $query->execute(['shift' => $shiftId]);
        $summary = $query->fetch();
        if (!$summary) {
            throw new RuntimeException('Shift tidak ditemukan.');
        }
        $summary['expected_cash'] = (int) $summary['opening_cash'] + (int) $summary['cash_in'] - (int) $summary['cash_refund'];
        return $summary;
    }

    public static function close(PDO $pdo, int $shiftId, int $userId, int $countedCash, string $note): void
    {
        $pdo->beginTransaction();
        try {
            $query = $pdo->prepare("SELECT * FROM shifts WHERE id = :id FOR UPDATE");
            $query->execute(['id' => $shiftId]);
            $shift = $query->fetch();
            if (!$shift || (int) $shift['user_id'] !== $userId || $shift['status'] !== 'open') {
                throw new RuntimeException('Shift tidak dapat ditutup atau bukan milik Anda.');
            }
            $summary = self::summary($pdo, $shiftId);
            $difference = $countedCash - (int) $summary['expected_cash'];
            if ($difference !== 0 && trim($note) === '') {
                throw new InvalidArgumentException('Catatan wajib diisi bila terdapat selisih kas.');
            }
            $update = $pdo->prepare(
                "UPDATE shifts SET status = 'closed', closed_at = NOW(), expected_cash = :expected,
                 counted_cash = :counted, cash_difference = :difference, difference_note = :note
                 WHERE id = :id AND status = 'open'"
            );
            $update->execute([
                'expected' => $summary['expected_cash'], 'counted' => $countedCash,
                'difference' => $difference, 'note' => trim($note) !== '' ? trim($note) : null, 'id' => $shiftId,
            ]);
            audit_log($pdo, 'SHIFT_CLOSE', 'shift', $shiftId, 'Shift ditutup', null, [
                'expected_cash' => $summary['expected_cash'],
                'counted_cash' => $countedCash,
                'cash_difference' => $difference,
            ]);
            $pdo->commit();
        } catch (Throwable $exception) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $exception;
        }
    }
}
