<?php
declare(strict_types=1);

function current_user(): ?array
{
    return $_SESSION['user'] ?? null;
}

function login_user(PDO $pdo, string $username, string $password): bool
{
    $statement = $pdo->prepare('SELECT * FROM users WHERE username = :username LIMIT 1');
    $statement->execute(['username' => $username]);
    $user = $statement->fetch();
    $now = new DateTimeImmutable();
    $valid = $user
        && (int) $user['is_active'] === 1
        && ($user['locked_until'] === null || new DateTimeImmutable($user['locked_until']) <= $now)
        && password_verify($password, $user['password_hash']);

    if (!$valid) {
        $pdo->beginTransaction();
        try {
            if ($user && (int) $user['is_active'] === 1
                && ($user['locked_until'] === null || new DateTimeImmutable($user['locked_until']) <= $now)) {
            $failedCount = (int) $user['failed_login_count'] + 1;
            $lockedUntil = $failedCount >= 5 ? $now->modify('+5 minutes')->format('Y-m-d H:i:s') : null;
            $update = $pdo->prepare(
                'UPDATE users SET failed_login_count = :failed, locked_until = :locked WHERE id = :id'
            );
            $update->execute(['failed' => min($failedCount, 255), 'locked' => $lockedUntil, 'id' => $user['id']]);
            }
            audit_log($pdo, 'LOGIN_FAILED', 'user', $user['id'] ?? null, 'Percobaan login gagal', null, ['username' => $username], $user ?: ['username' => $username]);
            $pdo->commit();
        } catch (Throwable $exception) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $exception;
        }
        return false;
    }

    $pdo->beginTransaction();
    try {
        $update = $pdo->prepare(
            'UPDATE users SET failed_login_count = 0, locked_until = NULL, last_login_at = NOW() WHERE id = :id'
        );
        $update->execute(['id' => $user['id']]);
        audit_log($pdo, 'LOGIN_SUCCESS', 'user', (int) $user['id'], 'Login berhasil');
        $pdo->commit();
    } catch (Throwable $exception) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $exception;
    }
    session_regenerate_id(true);
    $_SESSION['user'] = [
        'id' => (int) $user['id'],
        'username' => $user['username'],
        'full_name' => $user['full_name'],
        'role' => $user['role'],
        'must_change_password' => (int) $user['must_change_password'],
    ];
    return true;
}

function require_login(): void
{
    $user = current_user();
    if ($user === null) {
        redirect('login');
    }
    global $pdo;
    $statement = $pdo->prepare('SELECT is_active, role, full_name, must_change_password FROM users WHERE id = :id');
    $statement->execute(['id' => $user['id']]);
    $freshUser = $statement->fetch();
    if (!$freshUser || (int) $freshUser['is_active'] !== 1) {
        $_SESSION = [];
        session_regenerate_id(true);
        redirect('login');
    }
    $_SESSION['user']['role'] = $freshUser['role'];
    $_SESSION['user']['full_name'] = $freshUser['full_name'];
    $_SESSION['user']['must_change_password'] = (int) $freshUser['must_change_password'];
    $page = (string) ($_GET['page'] ?? 'dashboard');
    if ((int) $freshUser['must_change_password'] === 1 && $page !== 'change-password' && $page !== 'logout') {
        redirect('change-password');
    }
}

function require_role(array $roles): void
{
    require_login();
    if (!in_array(current_user()['role'], $roles, true)) {
        http_response_code(403);
        redirect('403');
    }
}

function logout_user(PDO $pdo): void
{
    $user = current_user();
    if ($user !== null && $user['role'] === 'receptionist') {
        $statement = $pdo->prepare("SELECT COUNT(*) FROM shifts WHERE user_id = :id AND status = 'open'");
        $statement->execute(['id' => $user['id']]);
        if ((int) $statement->fetchColumn() > 0) {
            throw new RuntimeException('Tutup shift Anda sebelum keluar.');
        }
    }
    if ($user !== null) {
        audit_log($pdo, 'LOGOUT', 'user', (int) $user['id'], 'Logout berhasil');
    }
    $_SESSION = [];
    if (ini_get('session.use_cookies')) {
        $params = session_get_cookie_params();
        setcookie(session_name(), '', time() - 42000, $params['path'], $params['domain'], $params['secure'], $params['httponly']);
    }
    session_destroy();
}
