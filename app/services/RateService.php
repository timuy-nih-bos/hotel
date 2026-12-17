<?php
declare(strict_types=1);

final class RateService
{
    public static function nightly(PDO $pdo, int $roomTypeId, string $nightDate): array
    {
        $typeQuery = $pdo->prepare('SELECT base_rate FROM room_types WHERE id = :id AND is_active = 1');
        $typeQuery->execute(['id' => $roomTypeId]);
        $baseRate = $typeQuery->fetchColumn();
        if ($baseRate === false || (int) $baseRate < 1) {
            throw new RuntimeException('Tipe kamar belum memiliki tarif dasar aktif.');
        }

        $seasonQuery = $pdo->prepare(
            "SELECT rate FROM rate_rules
             WHERE room_type_id = :type AND rule_type = 'high_season' AND is_active = 1
               AND start_date <= :night_start AND end_date >= :night_end"
        );
        $seasonQuery->execute(['type' => $roomTypeId, 'night_start' => $nightDate, 'night_end' => $nightDate]);
        $candidates = [];
        foreach ($seasonQuery->fetchAll(PDO::FETCH_COLUMN) as $rate) {
            $candidates[] = ['rate' => (int) $rate, 'basis' => 'high_season'];
        }

        $profile = $pdo->query('SELECT weekend_days FROM hotel_profile WHERE id = 1')->fetchColumn();
        $weekendDays = array_map('intval', explode(',', (string) $profile));
        $weekday = (int) (new DateTimeImmutable($nightDate))->format('N');
        if (in_array($weekday, $weekendDays, true)) {
            $weekendQuery = $pdo->prepare(
                "SELECT rate FROM rate_rules
                 WHERE room_type_id = :type AND rule_type = 'weekend' AND is_active = 1
                 LIMIT 1"
            );
            $weekendQuery->execute(['type' => $roomTypeId]);
            $weekendRate = $weekendQuery->fetchColumn();
            if ($weekendRate !== false) {
                $candidates[] = ['rate' => (int) $weekendRate, 'basis' => 'weekend'];
            }
        }
        if ($candidates === []) {
            return ['rate' => (int) $baseRate, 'basis' => 'base'];
        }
        usort($candidates, static fn(array $a, array $b): int => $a['rate'] <=> $b['rate']);
        return $candidates[0];
    }

    public static function nights(PDO $pdo, int $roomTypeId, string $arrival, string $departure): array
    {
        $from = new DateTimeImmutable($arrival);
        $until = new DateTimeImmutable($departure);
        if ($until <= $from || $from->diff($until)->days > 30) {
            throw new InvalidArgumentException('Masa inap harus 1 sampai 30 malam.');
        }
        $nights = [];
        while ($from < $until) {
            $date = $from->format('Y-m-d');
            $nights[] = ['date' => $date] + self::nightly($pdo, $roomTypeId, $date);
            $from = $from->modify('+1 day');
        }
        return $nights;
    }
}
