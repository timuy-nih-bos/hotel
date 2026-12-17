<?php
declare(strict_types=1);

final class NumberService
{
    public static function next(PDO $pdo, string $prefix, ?DateTimeImmutable $date = null): string
    {
        $date ??= new DateTimeImmutable();
        $year = $date->format('Y');
        $month = $date->format('m');
        $key = $prefix . '-' . $year . '-' . $month;
        $select = $pdo->prepare('SELECT last_number FROM number_sequences WHERE seq_key = :key FOR UPDATE');
        $select->execute(['key' => $key]);
        $last = $select->fetchColumn();
        if ($last === false) {
            $insert = $pdo->prepare('INSERT INTO number_sequences (seq_key, last_number) VALUES (:key, 1)');
            $insert->execute(['key' => $key]);
            $next = 1;
        } else {
            $next = (int) $last + 1;
            $update = $pdo->prepare('UPDATE number_sequences SET last_number = :number WHERE seq_key = :key');
            $update->execute(['number' => $next, 'key' => $key]);
        }
        return sprintf('%s/%s/%s/%04d', $prefix, $year, $month, $next);
    }
}
