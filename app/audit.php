<?php
declare(strict_types=1);

function audit_log(
    PDO $pdo,
    string $action,
    ?string $entityType = null,
    int|string|null $entityId = null,
    ?string $description = null,
    mixed $oldValues = null,
    mixed $newValues = null,
    ?array $actor = null
): void {
    $actor ??= $_SESSION['user'] ?? null;
    $statement = $pdo->prepare(
        'INSERT INTO audit_logs
         (user_id, username, user_role, action, entity_type, entity_id, description, old_values, new_values, ip_address)
         VALUES (:user_id, :username, :user_role, :action, :entity_type, :entity_id, :description, :old_values, :new_values, :ip_address)'
    );
    $statement->execute([
        'user_id' => $actor['id'] ?? null,
        'username' => $actor['username'] ?? null,
        'user_role' => $actor['role'] ?? null,
        'action' => $action,
        'entity_type' => $entityType,
        'entity_id' => $entityId === null ? null : (string) $entityId,
        'description' => $description,
        'old_values' => $oldValues === null ? null : json_encode($oldValues, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE),
        'new_values' => $newValues === null ? null : json_encode($newValues, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE),
        'ip_address' => $_SERVER['REMOTE_ADDR'] ?? null,
    ]);
}
