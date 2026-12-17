<?php
declare(strict_types=1);

require __DIR__ . '/../views/partials/header.php';

if ($page === 'login'): ?>
    <section class="login-card">
        <div class="brand-mark brand-mark-large">S</div>
        <span class="eyebrow">HOTEL NUSANTARA</span>
        <h1>Selamat datang</h1>
        <p>Masuk ke sistem operasional hotel.</p>
        <form method="post" class="form-stack">
            <?= csrf_field() ?>
            <input type="hidden" name="action" value="login">
            <label>Username<input name="username" autocomplete="username" required autofocus></label>
            <label>Password<input type="password" name="password" autocomplete="current-password" required></label>
            <button class="button button-primary button-wide" type="submit">Masuk ke SIMHOTEL</button>
        </form>
        <p class="muted small">Aplikasi operasional lokal · Tidak memerlukan koneksi internet</p>
    </section>
<?php elseif ($page === 'change-password'): ?>
    <section class="login-card">
        <span class="eyebrow">KEAMANAN AKUN</span>
        <h1>Ganti password</h1>
        <p>Untuk melanjutkan, buat password baru minimal 8 karakter yang memuat huruf dan angka.</p>
        <form method="post" class="form-stack">
            <?= csrf_field() ?><input type="hidden" name="action" value="change_password">
            <label>Password saat ini<input type="password" name="current_password" required></label>
            <label>Password baru<input type="password" name="password" minlength="8" required></label>
            <button class="button button-primary button-wide" type="submit">Simpan password baru</button>
        </form>
    </section>
<?php elseif ($page === '403' || $page === '404'): ?>
    <section class="empty-state"><div class="empty-icon"><?= $page === '403' ? '403' : '404' ?></div><h2><?= $page === '403' ? 'Akses ditolak' : 'Halaman tidak ditemukan' ?></h2><p><?= $page === '403' ? 'Akun Anda tidak memiliki hak untuk membuka halaman ini.' : 'Halaman yang diminta tidak tersedia.' ?></p><a class="button button-primary" href="index.php?page=dashboard">Kembali ke dashboard</a></section>
<?php elseif ($page === 'dashboard'):
    $roomSummary = $pdo->query("SELECT status, COUNT(*) AS total FROM rooms WHERE is_active = 1 GROUP BY status")->fetchAll();
    $roomCounts = array_fill_keys(['available', 'occupied', 'dirty', 'out_of_order'], 0);
    foreach ($roomSummary as $item) {
        $roomCounts[$item['status']] = (int) $item['total'];
    }
    $reservationCount = 0;
    $arrivals = 0;
    $departures = 0;
    $monthRevenue = 0;
    if ($user['role'] === 'receptionist') {
        $query = $pdo->prepare("SELECT COUNT(*) FROM reservations WHERE status = 'checked_in'");
        $query->execute();
        $reservationCount = (int) $query->fetchColumn();
        $query = $pdo->prepare("SELECT COUNT(*) FROM reservations WHERE status = 'booked' AND arrival_date = CURDATE()");
        $query->execute();
        $arrivals = (int) $query->fetchColumn();
        $query = $pdo->prepare("SELECT COUNT(*) FROM reservations WHERE status = 'checked_in' AND departure_date = CURDATE()");
        $query->execute();
        $departures = (int) $query->fetchColumn();
    } elseif ($user['role'] === 'manager') {
        $query = $pdo->query("SELECT COALESCE(SUM(grand_total), 0) FROM invoices WHERE YEAR(issued_at) = YEAR(CURDATE()) AND MONTH(issued_at) = MONTH(CURDATE())");
        $monthRevenue = (int) $query->fetchColumn();
    }
    ?>
    <section class="welcome-row">
        <div><span class="eyebrow"><?= e(hari_tanggal_id()) ?></span><h2>Halo, <?= e($user['full_name']) ?></h2><p class="muted"><?= $user['role'] === 'receptionist' ? 'Ringkasan operasional meja depan hari ini.' : ($user['role'] === 'manager' ? 'Pantau performa operasional Hotel Nusantara.' : 'Kelola konfigurasi dan data operasional hotel.') ?></p></div>
        <?php if ($user['role'] === 'receptionist'): ?><a class="button button-primary" href="index.php?page=front/reservations/new">+ Reservasi baru</a><?php endif; ?>
    </section>
    <div class="stat-grid">
        <article class="stat-card"><span class="stat-icon green">A</span><div><span>Kamar tersedia</span><strong><?= $roomCounts['available'] ?></strong></div><small>dari <?= array_sum($roomCounts) ?> kamar aktif</small></article>
        <article class="stat-card"><span class="stat-icon blue">O</span><div><span>Sedang terisi</span><strong><?= $roomCounts['occupied'] ?></strong></div><small>tamu menginap saat ini</small></article>
        <article class="stat-card"><span class="stat-icon orange">D</span><div><span>Perlu dibersihkan</span><strong><?= $roomCounts['dirty'] ?></strong></div><small>menunggu kesiapan kamar</small></article>
        <?php if ($user['role'] === 'receptionist'): ?>
            <article class="stat-card"><span class="stat-icon purple">T</span><div><span>Kedatangan hari ini</span><strong><?= $arrivals ?></strong></div><small><?= $departures ?> keberangkatan hari ini</small></article>
        <?php elseif ($user['role'] === 'manager'): ?>
            <article class="stat-card"><span class="stat-icon purple">Rp</span><div><span>Pendapatan bulan ini</span><strong class="stat-money"><?= e(rupiah($monthRevenue)) ?></strong></div><small>berdasarkan invoice terbit</small></article>
        <?php else: ?>
            <article class="stat-card"><span class="stat-icon purple">!</span><div><span>Di luar layanan</span><strong><?= $roomCounts['out_of_order'] ?></strong></div><small>kamar nonaktif operasional</small></article>
        <?php endif; ?>
    </div>
    <section class="panel"><div class="panel-heading"><div><h2>Ringkasan kamar</h2><p>Situasi kamar berdasarkan status saat ini</p></div><a class="text-link" href="index.php?page=front/rooms">Buka papan kamar →</a></div>
        <div class="status-summary"><?php foreach (['available' => 'Tersedia', 'occupied' => 'Terisi', 'dirty' => 'Kotor', 'out_of_order' => 'Perbaikan'] as $status => $label): ?><div><span class="status-dot dot-<?= e($status) ?>"></span><span><?= e($label) ?></span><strong><?= $roomCounts[$status] ?></strong></div><?php endforeach; ?></div>
    </section>
<?php elseif ($page === 'front/rooms'):
    $rooms = $pdo->query(
        'SELECT r.id, r.room_number, r.floor, r.status, rt.name AS type_name,
                g.full_name AS guest_name, res.departure_date
         FROM rooms r JOIN room_types rt ON rt.id = r.room_type_id
         LEFT JOIN reservation_rooms rr ON rr.room_id = r.id
         LEFT JOIN reservations res ON res.id = rr.reservation_id AND res.status = "checked_in"
         LEFT JOIN guests g ON g.id = res.guest_id
         WHERE r.is_active = 1 ORDER BY r.floor, r.room_number'
    )->fetchAll();
    $roomCounts = array_fill_keys(['available', 'occupied', 'dirty', 'out_of_order'], 0);
    foreach ($rooms as $room) {
        $roomCounts[$room['status']]++;
    }
    ?>
    <div class="toolbar"><div class="status-summary compact"><?php foreach (['available' => 'Tersedia', 'occupied' => 'Terisi', 'dirty' => 'Kotor', 'out_of_order' => 'Perbaikan'] as $status => $label): ?><div><span class="status-dot dot-<?= e($status) ?>"></span><span><?= e($label) ?></span><strong><?= $roomCounts[$status] ?></strong></div><?php endforeach; ?></div><span class="muted small">Pembaruan otomatis setiap 30 detik</span></div>
    <?php foreach (array_unique(array_column($rooms, 'floor')) as $floor): ?><section class="panel floor-panel"><div class="panel-heading"><div><h2>Lantai <?= e($floor) ?></h2><p><?= count(array_filter($rooms, static fn(array $r): bool => (int) $r['floor'] === (int) $floor)) ?> kamar</p></div></div><div class="room-grid">
        <?php foreach ($rooms as $room): if ((int) $room['floor'] !== (int) $floor) continue; ?>
            <article class="room-card room-<?= e($room['status']) ?>"><div class="room-top"><strong><?= e($room['room_number']) ?></strong><span class="status-pill"><?= e(['available' => 'Tersedia', 'occupied' => 'Terisi', 'dirty' => 'Kotor', 'out_of_order' => 'Perbaikan'][$room['status']]) ?></span></div><span><?= e($room['type_name']) ?></span><?php if ($room['guest_name']): ?><small><?= e($room['guest_name']) ?> · keluar <?= e(tanggal_id($room['departure_date'], false)) ?></small><?php endif; ?>
                <?php if ($user['role'] === 'receptionist' && in_array($room['status'], ['available', 'dirty'], true)): ?><form method="post"><?= csrf_field() ?><input type="hidden" name="action" value="room_status"><input type="hidden" name="room_id" value="<?= (int) $room['id'] ?>"><input type="hidden" name="status" value="<?= $room['status'] === 'dirty' ? 'available' : 'dirty' ?>"><button class="button button-small button-light" type="submit"><?= $room['status'] === 'dirty' ? 'Tandai siap' : 'Tandai kotor' ?></button></form><?php endif; ?>
            </article>
        <?php endforeach; ?>
    </div></section><?php endforeach; ?>
<?php elseif ($page === 'front/reservations' || $page === 'front/reservations/new'):
    if ($page === 'front/reservations/new'):
        $types = $pdo->query('SELECT id, name, capacity, base_rate FROM room_types WHERE is_active = 1 AND base_rate > 0 ORDER BY name')->fetchAll();
        $rooms = $pdo->query("SELECT id, room_number, room_type_id FROM rooms WHERE is_active = 1 AND status = 'available' ORDER BY room_number")->fetchAll();
        ?>
        <div class="page-actions"><a class="text-link" href="index.php?page=front/reservations">← Kembali ke daftar reservasi</a></div>
        <section class="panel form-panel"><div class="panel-heading"><div><h2>Informasi reservasi</h2><p>Isi data tamu sesuai identitas dan pilih tipe kamar</p></div></div>
        <form method="post" class="form-grid" data-reservation-form>
            <?= csrf_field() ?><?= form_once_field('reservation_create') ?><input type="hidden" name="action" value="reservation_create">
            <label>Sumber reservasi<select name="source" data-source required><option value="walk_in">Walk-in (check-in hari ini)</option><option value="phone">Telepon</option></select></label>
            <label>Nama lengkap tamu<input name="full_name" maxlength="100" required></label>
            <label>Nomor telepon<input name="phone" maxlength="30" required></label>
            <label class="span-2">Alamat<input name="address" maxlength="255" required></label>
            <label data-arrival-wrap hidden>Tanggal kedatangan<input type="date" name="arrival_date" min="<?= e(date('Y-m-d')) ?>" value="<?= e(date('Y-m-d')) ?>"></label>
            <label>Tanggal keberangkatan<input type="date" name="departure_date" min="<?= e(date('Y-m-d', strtotime('+1 day'))) ?>" value="<?= e(date('Y-m-d', strtotime('+1 day'))) ?>" required></label>
            <label>Jumlah tamu<input type="number" name="guest_count" min="1" max="10" value="1" required></label>
            <label>Tipe kamar<select name="room_type_id" data-room-type required><?php foreach ($types as $type): ?><option value="<?= (int) $type['id'] ?>"><?= e($type['name']) ?> · <?= e(rupiah($type['base_rate'])) ?>/malam</option><?php endforeach; ?></select></label>
            <label data-room-wrap>Kamar tersedia<select name="room_id" data-room-id><?php foreach ($rooms as $room): ?><option value="<?= (int) $room['id'] ?>" data-type="<?= (int) $room['room_type_id'] ?>">Kamar <?= e($room['room_number']) ?></option><?php endforeach; ?></select></label>
            <label class="span-2">Catatan<textarea name="notes" maxlength="255" rows="2"></textarea></label>
            <div class="estimate span-2" data-rate-estimate><strong>Estimasi tarif kamar</strong><span>Pilih tanggal untuk menghitung tarif per malam. Deposit dapat dicatat dari halaman folio setelah reservasi tersimpan.</span></div>
            <div class="span-2"><button class="button button-primary" type="submit">Simpan reservasi</button></div>
        </form></section>
        <?php
    else:
        $search = trim((string) ($_GET['q'] ?? ''));
        $status = (string) ($_GET['status'] ?? '');
        $pageNumber = max(1, (int) ($_GET['p'] ?? 1));
        $where = [];
        $params = [];
        if ($search !== '') {
            $where[] = '(res.reservation_no LIKE :reservation_search OR g.full_name LIKE :guest_search OR g.phone LIKE :phone_search)';
            $params['reservation_search'] = '%' . $search . '%';
            $params['guest_search'] = '%' . $search . '%';
            $params['phone_search'] = '%' . $search . '%';
        }
        if (in_array($status, ['booked', 'checked_in', 'checked_out', 'cancelled', 'no_show'], true)) {
            $where[] = 'res.status = :status';
            $params['status'] = $status;
        }
        $whereSql = $where ? 'WHERE ' . implode(' AND ', $where) : '';
        $query = $pdo->prepare(
            "SELECT res.id, res.reservation_no, res.status, res.source, res.arrival_date, res.departure_date, g.full_name, g.phone
             FROM reservations res JOIN guests g ON g.id = res.guest_id $whereSql
             ORDER BY res.created_at DESC LIMIT 25 OFFSET " . (($pageNumber - 1) * 25)
        );
        $query->execute($params);
        $reservations = $query->fetchAll();
        ?>
        <div class="toolbar"><form method="get" class="filter-form"><input type="hidden" name="page" value="front/reservations"><input name="q" value="<?= e($search) ?>" placeholder="Nama, telepon, atau nomor reservasi"><select name="status"><option value="">Semua status</option><?php foreach (['booked', 'checked_in', 'checked_out', 'cancelled', 'no_show'] as $option): ?><option value="<?= e($option) ?>" <?= $status === $option ? 'selected' : '' ?>><?= e(str_replace('_', ' ', ucfirst($option))) ?></option><?php endforeach; ?></select><button class="button button-light" type="submit">Cari</button></form><a class="button button-primary" href="index.php?page=front/reservations/new">+ Reservasi baru</a></div>
        <section class="panel"><div class="panel-heading"><div><h2>Daftar reservasi</h2><p>Reservasi terbaru, maksimal 25 baris per halaman</p></div></div><div class="table-wrap"><table><thead><tr><th>No. reservasi</th><th>Tamu</th><th>Kontak</th><th>Kedatangan</th><th>Keberangkatan</th><th>Status</th><th></th></tr></thead><tbody>
        <?php foreach ($reservations as $reservation): ?><tr><td class="mono"><?= e($reservation['reservation_no']) ?></td><td><strong><?= e($reservation['full_name']) ?></strong><small class="cell-sub"><?= e($reservation['source'] === 'walk_in' ? 'Walk-in' : 'Telepon') ?></small></td><td><?= e($reservation['phone']) ?></td><td><?= e(tanggal_id($reservation['arrival_date'], false)) ?></td><td><?= e(tanggal_id($reservation['departure_date'], false)) ?></td><td><span class="status-label status-<?= e($reservation['status']) ?>"><?= e(str_replace('_', ' ', ucfirst($reservation['status']))) ?></span></td><td><a class="text-link" href="index.php?page=front/reservations/view&id=<?= (int) $reservation['id'] ?>">Buka folio →</a></td></tr><?php endforeach; ?>
        <?php if ($reservations === []): ?><tr><td colspan="7" class="empty-cell">Belum ada reservasi yang sesuai.</td></tr><?php endif; ?>
        </tbody></table></div></section>
        <?php
    endif;
elseif ($page === 'front/reservations/view' || $page === 'front/checkin'):
    $reservationId = filter_var($_GET['id'] ?? null, FILTER_VALIDATE_INT);
    $reservationQuery = $pdo->prepare(
        'SELECT r.*, g.full_name, g.phone, g.address, u.full_name AS creator
         FROM reservations r JOIN guests g ON g.id = r.guest_id JOIN users u ON u.id = r.created_by WHERE r.id = :id'
    );
    $reservationQuery->execute(['id' => $reservationId ?: 0]);
    $reservation = $reservationQuery->fetch();
    if (!$reservation): ?>
        <div class="notice notice-error">Reservasi tidak ditemukan.</div>
    <?php else:
        $linesQuery = $pdo->prepare(
            'SELECT rr.id, rr.room_id, rr.room_type_id, rt.name AS type_name, r.room_number
             FROM reservation_rooms rr JOIN room_types rt ON rt.id = rr.room_type_id
             LEFT JOIN rooms r ON r.id = rr.room_id WHERE rr.reservation_id = :reservation ORDER BY rr.id'
        );
        $linesQuery->execute(['reservation' => $reservation['id']]);
        $lines = $linesQuery->fetchAll();
        $totals = FolioService::totals($pdo, (int) $reservation['id']);
        $nightsQuery = $pdo->prepare(
            'SELECT sn.night_date, sn.rate, sn.rate_basis, r.room_number
             FROM stay_nights sn JOIN reservation_rooms rr ON rr.id = sn.reservation_room_id
             JOIN rooms r ON r.id = sn.room_id WHERE rr.reservation_id = :reservation ORDER BY sn.night_date'
        );
        $nightsQuery->execute(['reservation' => $reservation['id']]);
        $nights = $nightsQuery->fetchAll();
        $chargesQuery = $pdo->prepare('SELECT * FROM charges WHERE reservation_id = :reservation ORDER BY id DESC');
        $chargesQuery->execute(['reservation' => $reservation['id']]);
        $charges = $chargesQuery->fetchAll();
        $paymentsQuery = $pdo->prepare('SELECT * FROM payments WHERE reservation_id = :reservation ORDER BY id DESC');
        $paymentsQuery->execute(['reservation' => $reservation['id']]);
        $payments = $paymentsQuery->fetchAll();
        $availableQuery = $pdo->prepare("SELECT r.id, r.room_number, r.room_type_id, rt.name AS type_name FROM rooms r JOIN room_types rt ON rt.id = r.room_type_id WHERE r.is_active = 1 AND r.status = 'available' ORDER BY r.room_number");
        $availableQuery->execute();
        $availableRooms = $availableQuery->fetchAll();
        ?>
        <div class="page-actions"><a class="text-link" href="index.php?page=front/reservations">← Kembali ke daftar</a><span class="status-label status-<?= e($reservation['status']) ?>"><?= e(str_replace('_', ' ', ucfirst($reservation['status']))) ?></span></div>
        <section class="panel"><div class="panel-heading"><div><span class="eyebrow">FOLIO TAMU</span><h2><?= e($reservation['full_name']) ?></h2><p class="mono"><?= e($reservation['reservation_no']) ?> · <?= e($reservation['phone']) ?></p></div><div class="balance-box"><small>Saldo folio</small><strong><?= e(rupiah($totals['balance'])) ?></strong></div></div>
        <div class="detail-grid"><div><span>Alamat</span><strong><?= e($reservation['address']) ?></strong></div><div><span>Tanggal menginap</span><strong><?= e(tanggal_id($reservation['arrival_date'], false)) ?> — <?= e(tanggal_id($reservation['departure_date'], false)) ?></strong></div><div><span>Jumlah tamu</span><strong><?= (int) $reservation['guest_count'] ?> orang</strong></div><div><span>Dibuat oleh</span><strong><?= e($reservation['creator']) ?></strong></div></div></section>

        <?php if ($reservation['status'] === 'booked' && $reservation['arrival_date'] === date('Y-m-d') && $user['role'] === 'receptionist'): ?>
            <section class="panel"><div class="panel-heading"><div><h2>Check-in</h2><p>Tentukan kamar tersedia untuk setiap tipe yang dipesan</p></div></div>            <form method="post" class="form-grid"><?= csrf_field() ?><?= form_once_field('checkin') ?><input type="hidden" name="action" value="checkin"><input type="hidden" name="reservation_id" value="<?= (int) $reservation['id'] ?>">
                <?php foreach ($lines as $index => $line): ?><label>Kamar untuk <?= e($line['type_name']) ?><select name="room_ids[]" required><option value="">Pilih kamar</option><?php foreach ($availableRooms as $room): if ((int) $room['room_type_id'] !== (int) $line['room_type_id']) continue; ?><option value="<?= (int) $room['id'] ?>"><?= e($room['room_number']) ?></option><?php endforeach; ?></select></label><?php endforeach; ?>
                <div><button class="button button-primary" type="submit">Konfirmasi check-in</button></div>
            </form></section>
        <?php endif; ?>
        <?php if ($reservation['status'] === 'booked' && $user['role'] === 'receptionist'): ?>
            <section class="panel"><div class="panel-heading"><div><h2>Kelola reservasi</h2><p>Pembatalan menghitung refund sesuai kebijakan profil hotel.</p></div></div><div class="two-column">
                <form method="post" class="form-stack" data-confirm="Konfirmasi pembatalan reservasi ini?"><?= csrf_field() ?><?= form_once_field('reservation_cancel') ?><input type="hidden" name="action" value="reservation_cancel"><input type="hidden" name="reservation_id" value="<?= (int) $reservation['id'] ?>"><label>Alasan pembatalan<input name="reason" maxlength="255" required></label><label>Metode refund<select name="refund_method"><option value="cash">Tunai</option><option value="edc">EDC</option></select></label><label>Kode approval EDC<input name="approval" maxlength="30"></label><button class="button button-danger" type="submit">Batalkan reservasi</button></form>
                <?php if ($reservation['arrival_date'] < date('Y-m-d')): ?><form method="post" class="form-stack" data-confirm="Tandai reservasi ini sebagai no-show?"><?= csrf_field() ?><?= form_once_field('reservation_no_show') ?><input type="hidden" name="action" value="reservation_no_show"><input type="hidden" name="reservation_id" value="<?= (int) $reservation['id'] ?>"><label>Alasan no-show<input name="reason" maxlength="255" required></label><label>Metode refund<select name="refund_method"><option value="cash">Tunai</option><option value="edc">EDC</option></select></label><label>Kode approval EDC<input name="approval" maxlength="30"></label><button class="button button-light" type="submit">Tandai no-show</button></form><?php endif; ?>
            </div></section>
        <?php endif; ?>
        <?php if ($reservation['status'] === 'checked_in' && $user['role'] === 'receptionist'): ?>
            <section class="panel"><div class="panel-heading"><div><h2>Kelola masa inap</h2><p>Pindah kamar menghitung ulang tarif untuk malam hari ini dan sesudahnya.</p></div></div><div class="two-column">
                <form method="post" class="form-stack"><?= csrf_field() ?><input type="hidden" name="action" value="room_move"><input type="hidden" name="reservation_id" value="<?= (int) $reservation['id'] ?>"><label>Baris kamar<select name="reservation_room_id" required><?php foreach ($lines as $line): ?><option value="<?= (int) $line['id'] ?>">Kamar <?= e($line['room_number'] ?? 'belum dipilih') ?> · <?= e($line['type_name']) ?></option><?php endforeach; ?></select></label><label>Kamar tujuan<select name="to_room_id" required><option value="">Pilih kamar tersedia</option><?php foreach ($availableRooms as $room): ?><option value="<?= (int) $room['id'] ?>"><?= e($room['room_number']) ?> · <?= e($room['type_name']) ?></option><?php endforeach; ?></select></label><label>Alasan pindah kamar<input name="reason" maxlength="255" required></label><button class="button button-primary" type="submit">Pindah kamar</button></form>
                <form method="post" class="form-stack"><?= csrf_field() ?><input type="hidden" name="action" value="extend_stay"><input type="hidden" name="reservation_id" value="<?= (int) $reservation['id'] ?>"><label>Tanggal keluar baru<input type="date" name="departure_date" min="<?= e(date('Y-m-d', strtotime($reservation['departure_date'] . ' +1 day'))) ?>" max="<?= e(date('Y-m-d', strtotime($reservation['arrival_date'] . ' +30 days'))) ?>" required></label><button class="button button-primary" type="submit">Perpanjang menginap</button></form>
            </div></section>
        <?php endif; ?>

        <section class="panel"><div class="panel-heading"><div><h2>Tagihan kamar</h2><p>Malam dan tarif yang dibekukan saat check-in</p></div></div><div class="table-wrap"><table><thead><tr><th>Kamar</th><th>Tanggal malam</th><th>Dasar tarif</th><th>Tarif</th></tr></thead><tbody><?php foreach ($nights as $night): ?><tr><td><?= e($night['room_number']) ?></td><td><?= e(tanggal_id($night['night_date'], false)) ?></td><td><?= e(str_replace('_', ' ', $night['rate_basis'])) ?></td><td><?= e(rupiah($night['rate'])) ?></td></tr><?php endforeach; ?><?php if ($nights === []): ?><tr><td colspan="4" class="empty-cell">Belum ada malam yang dibukukan.</td></tr><?php endif; ?></tbody></table></div><div class="totals-row"><span>Total kamar</span><strong><?= e(rupiah($totals['room_total'])) ?></strong></div></section>

        <section class="panel"><div class="panel-heading"><div><h2>Layanan tambahan</h2><p>Charge yang dibatalkan tetap ditampilkan untuk audit</p></div></div><div class="table-wrap"><table><thead><tr><th>Deskripsi</th><th>Jumlah</th><th>Total</th><th>Status / aksi</th></tr></thead><tbody><?php foreach ($charges as $charge): ?><tr class="<?= $charge['is_voided'] ? 'row-voided' : '' ?>"><td><?= e($charge['description']) ?></td><td><?= (int) $charge['qty'] ?></td><td><?= e(rupiah($charge['amount'])) ?></td><td><?php if ($charge['is_voided']): ?>Void: <?= e($charge['void_reason']) ?><?php elseif ($reservation['status'] === 'checked_in' && $user['role'] === 'receptionist'): ?><form method="post" class="inline-form"><?= csrf_field() ?><?= form_once_field('charge_void') ?><input type="hidden" name="action" value="charge_void"><input type="hidden" name="reservation_id" value="<?= (int) $reservation['id'] ?>"><input type="hidden" name="charge_id" value="<?= (int) $charge['id'] ?>"><input name="reason" minlength="5" placeholder="Alasan void" required><button class="button button-small button-light" type="submit">Void</button></form><?php else: ?>Aktif<?php endif; ?></td></tr><?php endforeach; ?><?php if ($charges === []): ?><tr><td colspan="4" class="empty-cell">Belum ada layanan tambahan.</td></tr><?php endif; ?></tbody></table></div>
        <?php if ($reservation['status'] === 'checked_in' && $user['role'] === 'receptionist'):
            $services = $pdo->query('SELECT id, name, category, price, is_open_price FROM services WHERE is_active = 1 ORDER BY name')->fetchAll(); ?>
            <form method="post" class="inline-form"><?= csrf_field() ?><?= form_once_field('charge_add') ?><input type="hidden" name="action" value="charge_add"><input type="hidden" name="reservation_id" value="<?= (int) $reservation['id'] ?>"><select name="service_id" required><option value="">Pilih layanan</option><?php foreach ($services as $service): ?><option value="<?= (int) $service['id'] ?>" data-open="<?= (int) $service['is_open_price'] ?>" data-price="<?= (int) $service['price'] ?>"><?= e($service['name']) ?> · <?= e($service['category']) ?></option><?php endforeach; ?></select><input name="qty" type="number" min="1" value="1" aria-label="Jumlah" required><input name="unit_price" type="number" min="0" placeholder="Harga (bila terbuka)"><input name="description" placeholder="Keterangan bila diperlukan"><select name="room_id"><option value="0">Kamar (minibar)</option><?php foreach ($lines as $line): if ($line['room_id']): ?><option value="<?= (int) $line['room_id'] ?>"><?= e($line['room_number']) ?></option><?php endif; endforeach; ?></select><input type="hidden" name="reservation_room_id" value="<?= (int) ($lines[0]['id'] ?? 0) ?>"><button class="button button-primary" type="submit">Tambah layanan</button></form>
        <?php endif; ?></section>

        <section class="panel"><div class="panel-heading"><div><h2>Pembayaran</h2><p>Deposit, pembayaran, dan pengembalian tercatat per transaksi</p></div></div><div class="table-wrap"><table><thead><tr><th>No. struk</th><th>Jenis</th><th>Metode</th><th>Nominal</th><th>Status / aksi</th></tr></thead><tbody><?php foreach ($payments as $payment): ?><tr class="<?= $payment['is_voided'] ? 'row-voided' : '' ?>"><td class="mono"><?= e($payment['payment_no']) ?></td><td><?= e(ucfirst($payment['payment_type'])) ?></td><td><?= e(strtoupper($payment['method'])) ?></td><td><?= e(rupiah($payment['amount'])) ?></td><td><?php if ($payment['is_voided']): ?>Void: <?= e($payment['void_reason']) ?><?php elseif ($reservation['status'] !== 'checked_out' && $user['role'] === 'receptionist'): ?><form method="post" class="inline-form"><?= csrf_field() ?><?= form_once_field('payment_void') ?><input type="hidden" name="action" value="payment_void"><input type="hidden" name="reservation_id" value="<?= (int) $reservation['id'] ?>"><input type="hidden" name="payment_id" value="<?= (int) $payment['id'] ?>"><input name="reason" minlength="5" placeholder="Alasan void" required><button class="button button-small button-light" type="submit">Void</button></form><?php else: ?>Tercatat<?php endif; ?></td></tr><?php endforeach; ?><?php if ($payments === []): ?><tr><td colspan="5" class="empty-cell">Belum ada pembayaran.</td></tr><?php endif; ?></tbody></table></div>
        <?php if (in_array($reservation['status'], ['booked', 'checked_in'], true) && $user['role'] === 'receptionist'): ?>
            <form method="post" class="inline-form"><?= csrf_field() ?><?= form_once_field('payment_add') ?><input type="hidden" name="action" value="payment_add"><input type="hidden" name="reservation_id" value="<?= (int) $reservation['id'] ?>"><select name="payment_type"><option value="deposit">Deposit</option><option value="payment">Pembayaran</option><?php if ($totals['balance'] < 0): ?><option value="refund">Refund sisa deposit (maks. <?= e(rupiah(abs($totals['balance']))) ?>)</option><?php endif; ?></select><select name="method" data-payment-method><option value="cash">Tunai</option><option value="edc">EDC</option></select><input name="amount" type="number" min="1" max="<?= $totals['balance'] < 0 ? abs($totals['balance']) : '' ?>" placeholder="Nominal rupiah" required><input name="cash_tendered" type="number" min="0" placeholder="Uang diterima"><input name="approval" placeholder="Kode approval EDC"><input name="last4" maxlength="4" pattern="[0-9]{4}" placeholder="4 digit kartu"><button class="button button-primary" type="submit">Catat pembayaran</button></form>
        <?php endif; ?></section>
        <section class="panel"><div class="totals-list"><div><span>Tagihan kamar</span><strong><?= e(rupiah($totals['room_total'])) ?></strong></div><div><span>Layanan</span><strong><?= e(rupiah($totals['charges_total'])) ?></strong></div><div><span>Total tagihan</span><strong><?= e(rupiah($totals['grand_total'])) ?></strong></div><div><span>Dibayar bersih</span><strong><?= e(rupiah($totals['paid_total'])) ?></strong></div><div class="total-emphasis"><span>Saldo</span><strong><?= e(rupiah($totals['balance'])) ?></strong></div></div>
            <?php if ($reservation['status'] === 'checked_in' && $user['role'] === 'receptionist'): ?><form method="post" class="action-row" data-confirm="Pastikan saldo folio sudah nol. Check-out tidak dapat dibatalkan."><?= csrf_field() ?><?= form_once_field('checkout') ?><input type="hidden" name="action" value="checkout"><input type="hidden" name="reservation_id" value="<?= (int) $reservation['id'] ?>"><button class="button button-danger" type="submit" <?= $totals['balance'] !== 0 ? 'disabled' : '' ?>>Selesaikan check-out</button><?php if ($totals['balance'] !== 0): ?><span class="muted small">Saldo harus Rp 0 sebelum check-out.</span><?php endif; ?></form><?php endif; ?>
        </section>
        <?php
    endif;
elseif ($page === 'front/shift'):
    $query = $pdo->prepare("SELECT id FROM shifts WHERE user_id = :user AND status = 'open' LIMIT 1");
    $query->execute(['user' => $user['id']]);
    $shiftId = $query->fetchColumn();
    if ($shiftId !== false):
        $summary = ShiftService::summary($pdo, (int) $shiftId);
        ?>
        <section class="stat-grid shift-stats"><article class="stat-card"><div><span>Kas awal</span><strong><?= e(rupiah($summary['opening_cash'])) ?></strong></div></article><article class="stat-card"><div><span>Tunai masuk</span><strong><?= e(rupiah($summary['cash_in'])) ?></strong></div></article><article class="stat-card"><div><span>Refund tunai</span><strong><?= e(rupiah($summary['cash_refund'])) ?></strong></div></article><article class="stat-card"><div><span>Kas seharusnya</span><strong><?= e(rupiah($summary['expected_cash'])) ?></strong></div></article></section>
        <section class="panel"><div class="panel-heading"><div><h2>Tutup shift</h2><p>Hitung kas fisik. Catatan wajib bila ada selisih.</p></div><span class="status-label status-checked_in">Shift terbuka</span></div>
            <form method="post" class="form-grid compact-grid"><?= csrf_field() ?><?= form_once_field('shift_close') ?><input type="hidden" name="action" value="shift_close"><input type="hidden" name="shift_id" value="<?= (int) $shiftId ?>"><label>Kas fisik<input type="number" name="counted_cash" min="0" value="<?= (int) $summary['expected_cash'] ?>" required></label><label>Catatan selisih<textarea name="difference_note" rows="2"></textarea></label><div><button class="button button-danger" type="submit">Tutup dan kunci shift</button></div></form></section>
    <?php else: ?>
        <section class="panel narrow-panel"><div class="panel-heading"><div><h2>Buka shift</h2><p>Masukkan kas awal sebelum mulai menerima transaksi.</p></div></div><form method="post" class="form-stack"><?= csrf_field() ?><?= form_once_field('shift_open') ?><input type="hidden" name="action" value="shift_open"><label>Kas awal (rupiah)<input type="number" name="opening_cash" min="0" value="0" required></label><button class="button button-primary" type="submit">Buka shift</button></form></section>
    <?php endif; ?>
<?php elseif ($page === 'admin/users'):
    $users = $pdo->query('SELECT id, username, full_name, role, is_active, must_change_password, last_login_at FROM users ORDER BY full_name')->fetchAll();
    ?>
    <div class="two-column"><section class="panel"><div class="panel-heading"><div><h2>Pengguna sistem</h2><p>Akun Admin seed dikelola langsung melalui instalasi.</p></div></div><div class="table-wrap"><table><thead><tr><th>Pengguna</th><th>Role</th><th>Status</th><th>Aksi</th></tr></thead><tbody><?php foreach ($users as $account): ?><tr><td><strong><?= e($account['full_name']) ?></strong><small class="cell-sub"><?= e($account['username']) ?></small><?php if ($account['role'] !== 'admin'): ?><form method="post" class="user-edit-form"><?= csrf_field() ?><input type="hidden" name="action" value="user_update"><input type="hidden" name="user_id" value="<?= (int) $account['id'] ?>"><input name="full_name" value="<?= e($account['full_name']) ?>" maxlength="100" required><select name="role"><option value="receptionist" <?= $account['role'] === 'receptionist' ? 'selected' : '' ?>>Resepsionis</option><option value="manager" <?= $account['role'] === 'manager' ? 'selected' : '' ?>>Manajer</option></select><button class="button button-small button-light" type="submit">Simpan</button></form><?php endif; ?></td><td><?= e(ucfirst($account['role'])) ?></td><td><?= $account['is_active'] ? 'Aktif' : 'Nonaktif' ?></td><td><?php if ($account['role'] !== 'admin'): ?><div class="user-actions"><form method="post"><?= csrf_field() ?><input type="hidden" name="action" value="user_toggle"><input type="hidden" name="user_id" value="<?= (int) $account['id'] ?>"><button class="button button-small button-light" type="submit"><?= $account['is_active'] ? 'Nonaktifkan' : 'Aktifkan' ?></button></form><form method="post" data-confirm="Buat password sementara baru? Password lama tidak dapat digunakan."><?= csrf_field() ?><input type="hidden" name="action" value="user_reset_password"><input type="hidden" name="user_id" value="<?= (int) $account['id'] ?>"><button class="button button-small button-light" type="submit">Reset sandi</button></form></div><?php endif; ?></td></tr><?php endforeach; ?></tbody></table></div></section>
    <section class="panel"><div class="panel-heading"><div><h2>Buat akun</h2><p>Pengguna baru wajib mengganti password saat login pertama.</p></div></div><form method="post" class="form-stack"><?= csrf_field() ?><input type="hidden" name="action" value="user_create"><label>Username<input name="username" pattern="[a-z0-9._]{3,30}" minlength="3" maxlength="30" required></label><label>Nama lengkap<input name="full_name" maxlength="100" required></label><label>Role<select name="role"><option value="receptionist">Resepsionis</option><option value="manager">Manajer</option></select></label><label>Password awal<input name="password" type="password" minlength="8" required></label><button class="button button-primary" type="submit">Buat pengguna</button></form></section></div>
<?php elseif ($page === 'admin/hotel-profile'):
    $profile = $pdo->query('SELECT * FROM hotel_profile WHERE id = 1')->fetch();
    $weekendSelection = array_map('intval', explode(',', (string) $profile['weekend_days']));
    ?>
    <section class="panel form-panel"><div class="panel-heading"><div><h2>Profil dan kebijakan hotel</h2><p>Perubahan kebijakan berlaku untuk transaksi berikutnya.</p></div></div>
    <form method="post" enctype="multipart/form-data" class="form-grid"><?= csrf_field() ?><input type="hidden" name="action" value="hotel_profile_update">
        <label>Nama hotel<input name="name" maxlength="120" value="<?= e($profile['name']) ?>" required></label>
        <label>Telepon<input name="phone" maxlength="30" value="<?= e($profile['phone']) ?>"></label>
        <label class="span-2">Alamat<textarea name="address" maxlength="255" rows="2" required><?= e($profile['address']) ?></textarea></label>
        <label class="span-2">Teks kaki invoice<input name="invoice_footer" maxlength="255" value="<?= e($profile['invoice_footer']) ?>"></label>
        <label>Jam check-in<input type="time" name="checkin_time" value="<?= e(substr((string) $profile['checkin_time'], 0, 5)) ?>" required></label>
        <label>Jam check-out<input type="time" name="checkout_time" value="<?= e(substr((string) $profile['checkout_time'], 0, 5)) ?>" required></label>
        <fieldset class="span-2"><legend>Hari weekend</legend><div class="weekday-options"><?php foreach ([1 => 'Senin', 2 => 'Selasa', 3 => 'Rabu', 4 => 'Kamis', 5 => 'Jumat', 6 => 'Sabtu', 7 => 'Minggu'] as $day => $label): ?><label class="check-option"><input type="checkbox" name="weekend_days[]" value="<?= $day ?>" <?= in_array($day, $weekendSelection, true) ? 'checked' : '' ?>><?= e($label) ?></label><?php endforeach; ?></div></fieldset>
        <label>Refund pembatalan (%)<input type="number" name="cancel_refund_percent" min="0" max="100" value="<?= (int) $profile['cancel_refund_percent'] ?>" required></label>
        <label>Refund no-show (%)<input type="number" name="noshow_refund_percent" min="0" max="100" value="<?= (int) $profile['noshow_refund_percent'] ?>" required></label>
        <label class="span-2">Logo PNG/JPG (maks. 1 MB)<input type="file" name="logo" accept="image/png,image/jpeg"><?php if ($profile['logo_path']): ?><img class="hotel-logo-preview" src="index.php?page=admin/logo" alt="Logo hotel tersimpan"><?php endif; ?></label>
        <div class="span-2"><button class="button button-primary" type="submit">Simpan profil</button></div>
    </form></section>
<?php elseif ($page === 'admin/room-types'):
    $types = $pdo->query('SELECT rt.*, COUNT(r.id) AS room_count FROM room_types rt LEFT JOIN rooms r ON r.room_type_id = rt.id AND r.is_active = 1 GROUP BY rt.id ORDER BY rt.name')->fetchAll(); ?>
    <div class="two-column"><section class="panel"><div class="panel-heading"><div><h2>Tipe kamar</h2><p>Tarif dasar ditetapkan oleh Manajer.</p></div></div><div class="table-wrap"><table><thead><tr><th>Nama</th><th>Kapasitas</th><th>Kamar aktif</th><th>Tarif dasar</th><th>Status</th><th>Aksi</th></tr></thead><tbody><?php foreach ($types as $type): ?><tr><td><strong><?= e($type['name']) ?></strong><small class="cell-sub"><?= e($type['description']) ?></small></td><td><?= (int) $type['capacity'] ?> orang</td><td><?= (int) $type['room_count'] ?></td><td><?= e(rupiah($type['base_rate'])) ?></td><td><?= $type['is_active'] ? 'Aktif' : 'Nonaktif' ?></td><td><form method="post"><?= csrf_field() ?><input type="hidden" name="action" value="room_type_toggle"><input type="hidden" name="room_type_id" value="<?= (int) $type['id'] ?>"><button class="button button-small button-light" type="submit"><?= $type['is_active'] ? 'Nonaktifkan' : 'Aktifkan' ?></button></form></td></tr><?php endforeach; ?></tbody></table></div></section>
    <section class="panel"><div class="panel-heading"><div><h2>Tambah tipe kamar</h2><p>Tipe baru belum bisa dipesan sampai tarif diatur.</p></div></div><form method="post" class="form-stack"><?= csrf_field() ?><input type="hidden" name="action" value="room_type_create"><label>Nama tipe<input name="name" maxlength="60" required></label><label>Kapasitas<input type="number" name="capacity" min="1" max="10" value="2" required></label><label>Deskripsi<textarea name="description" maxlength="255" rows="3"></textarea></label><button class="button button-primary" type="submit">Tambah tipe</button></form></section></div>
<?php elseif ($page === 'admin/rooms'):
    $types = $pdo->query('SELECT id, name FROM room_types WHERE is_active = 1 ORDER BY name')->fetchAll();
    $rooms = $pdo->query('SELECT r.*, rt.name AS type_name FROM rooms r JOIN room_types rt ON rt.id = r.room_type_id ORDER BY r.floor, r.room_number')->fetchAll(); ?>
    <section class="panel"><div class="panel-heading"><div><h2>Tambah nomor kamar</h2><p>Nomor unik alfanumerik, status awal tersedia.</p></div></div><form method="post" class="inline-form"><?= csrf_field() ?><input type="hidden" name="action" value="room_create"><input name="room_number" maxlength="10" placeholder="Nomor kamar" required><select name="room_type_id" required><?php foreach ($types as $type): ?><option value="<?= (int) $type['id'] ?>"><?= e($type['name']) ?></option><?php endforeach; ?></select><input type="number" name="floor" min="1" max="99" value="1" aria-label="Lantai" required><button class="button button-primary" type="submit">Tambah kamar</button></form></section>
    <section class="panel"><div class="panel-heading"><div><h2>Daftar kamar</h2><p><?= count($rooms) ?> kamar tercatat</p></div></div><div class="table-wrap"><table><thead><tr><th>Nomor</th><th>Tipe</th><th>Lantai</th><th>Status</th><th>Aktif</th><th>Aksi</th></tr></thead><tbody><?php foreach ($rooms as $room): ?><tr><td><strong><?= e($room['room_number']) ?></strong></td><td><?= e($room['type_name']) ?></td><td><?= (int) $room['floor'] ?></td><td><?= e($room['status']) ?><?= $room['out_of_order_reason'] ? '<small class="cell-sub">' . e($room['out_of_order_reason']) . '</small>' : '' ?></td><td><?= $room['is_active'] ? 'Ya' : 'Tidak' ?></td><td><div class="user-actions"><?php if ($room['status'] === 'out_of_order'): ?><form method="post"><?= csrf_field() ?><input type="hidden" name="action" value="room_restore"><input type="hidden" name="room_id" value="<?= (int) $room['id'] ?>"><button class="button button-small button-light" type="submit">Pulihkan</button></form><?php elseif ($room['is_active'] && in_array($room['status'], ['available', 'dirty'], true)): ?><form method="post" class="user-edit-form"><?= csrf_field() ?><input type="hidden" name="action" value="room_ooo"><input type="hidden" name="room_id" value="<?= (int) $room['id'] ?>"><input name="reason" placeholder="Alasan perbaikan" maxlength="255" required><button class="button button-small button-light" type="submit">Perbaikan</button></form><?php endif; ?><?php if ($room['status'] !== 'occupied'): ?><form method="post"><?= csrf_field() ?><input type="hidden" name="action" value="room_toggle"><input type="hidden" name="room_id" value="<?= (int) $room['id'] ?>"><button class="button button-small button-light" type="submit"><?= $room['is_active'] ? 'Nonaktifkan' : 'Aktifkan' ?></button></form><?php endif; ?></div></td></tr><?php endforeach; ?></tbody></table></div></section>
<?php elseif ($page === 'admin/services'):
    $services = $pdo->query(
        'SELECT s.*, i.name AS item_name FROM services s
         LEFT JOIN inventory_items i ON i.id = s.inventory_item_id ORDER BY s.name'
    )->fetchAll();
    $minibarItems = $pdo->query("SELECT id, name FROM inventory_items WHERE kind = 'minibar' AND is_active = 1 ORDER BY name")->fetchAll();
    ?>
    <div class="two-column"><section class="panel"><div class="panel-heading"><div><h2>Master layanan</h2><p>Harga transaksi mengacu ke master layanan.</p></div></div><div class="table-wrap"><table><thead><tr><th>Nama / kategori</th><th>Harga</th><th>Item minibar</th><th>Status</th><th>Aksi</th></tr></thead><tbody><?php foreach ($services as $service): ?><tr><td><strong><?= e($service['name']) ?></strong><small class="cell-sub"><?= e($service['category']) ?><?= $service['is_open_price'] ? ' · harga terbuka' : '' ?></small></td><td><?= e(rupiah($service['price'])) ?></td><td><?= e($service['item_name'] ?? '-') ?></td><td><?= $service['is_active'] ? 'Aktif' : 'Nonaktif' ?></td><td><div class="user-actions"><form method="post"><?= csrf_field() ?><input type="hidden" name="action" value="service_toggle"><input type="hidden" name="service_id" value="<?= (int) $service['id'] ?>"><button class="button button-small button-light" type="submit"><?= $service['is_active'] ? 'Nonaktifkan' : 'Aktifkan' ?></button></form><details><summary class="text-link">Edit</summary><form method="post" class="season-edit-form"><?= csrf_field() ?><input type="hidden" name="action" value="service_update"><input type="hidden" name="service_id" value="<?= (int) $service['id'] ?>"><label>Nama<input name="name" value="<?= e($service['name']) ?>" maxlength="100" required></label><label>Kategori<select name="category"><?php foreach (['laundry', 'minibar', 'fine', 'other'] as $category): ?><option value="<?= e($category) ?>" <?= $category === $service['category'] ? 'selected' : '' ?>><?= e(ucfirst($category)) ?></option><?php endforeach; ?></select></label><label>Harga<input type="number" name="price" min="0" value="<?= (int) $service['price'] ?>" required></label><label>Item minibar<select name="inventory_item_id"><option value="0">Pilih item</option><?php foreach ($minibarItems as $item): ?><option value="<?= (int) $item['id'] ?>" <?= (int) $item['id'] === (int) $service['inventory_item_id'] ? 'selected' : '' ?>><?= e($item['name']) ?></option><?php endforeach; ?></select></label><label class="check-option"><input type="checkbox" name="is_open_price" value="1" <?= $service['is_open_price'] ? 'checked' : '' ?>>Harga terbuka</label><button class="button button-small button-primary" type="submit">Simpan</button></form></details></div></td></tr><?php endforeach; ?></tbody></table></div></section>
    <section class="panel"><div class="panel-heading"><div><h2>Tambah layanan</h2><p>Harga terbuka hanya untuk kategori denda/lainnya.</p></div></div><form method="post" class="form-stack"><?= csrf_field() ?><input type="hidden" name="action" value="service_create"><label>Nama layanan<input name="name" maxlength="100" required></label><label>Kategori<select name="category"><option value="laundry">Laundry</option><option value="minibar">Minibar</option><option value="fine">Denda</option><option value="other">Lainnya</option></select></label><label>Harga rupiah<input type="number" name="price" min="0" value="0" required></label><label>Item minibar<select name="inventory_item_id"><option value="0">Pilih bila kategori minibar</option><?php foreach ($minibarItems as $item): ?><option value="<?= (int) $item['id'] ?>"><?= e($item['name']) ?></option><?php endforeach; ?></select></label><label class="check-option"><input type="checkbox" name="is_open_price" value="1">Harga diisi saat transaksi</label><button class="button button-primary" type="submit">Tambah layanan</button></form></section></div>
<?php elseif ($page === 'admin/inventory-items'):
    $items = $pdo->query('SELECT * FROM inventory_items ORDER BY name')->fetchAll(); ?>
    <div class="two-column"><section class="panel"><div class="panel-heading"><div><h2>Item persediaan</h2><p>Perubahan stok dilakukan pada menu Manajer.</p></div></div><div class="table-wrap"><table><thead><tr><th>Nama</th><th>Jenis</th><th>Satuan</th><th>Stok minimum</th><th>Status</th><th>Aksi</th></tr></thead><tbody><?php foreach ($items as $item): ?><tr><td><strong><?= e($item['name']) ?></strong></td><td><?= e($item['kind']) ?></td><td><?= e($item['unit']) ?></td><td><?= (int) $item['min_stock'] ?></td><td><?= $item['is_active'] ? 'Aktif' : 'Nonaktif' ?></td><td><div class="user-actions"><form method="post"><?= csrf_field() ?><input type="hidden" name="action" value="inventory_item_toggle"><input type="hidden" name="item_id" value="<?= (int) $item['id'] ?>"><button class="button button-small button-light" type="submit"><?= $item['is_active'] ? 'Nonaktifkan' : 'Aktifkan' ?></button></form><details><summary class="text-link">Edit</summary><form method="post" class="season-edit-form"><?= csrf_field() ?><input type="hidden" name="action" value="inventory_item_update"><input type="hidden" name="item_id" value="<?= (int) $item['id'] ?>"><label>Nama<input name="name" value="<?= e($item['name']) ?>" maxlength="80" required></label><label>Jenis<select name="kind"><option value="minibar" <?= $item['kind'] === 'minibar' ? 'selected' : '' ?>>Minibar</option><option value="amenity" <?= $item['kind'] === 'amenity' ? 'selected' : '' ?>>Amenity</option></select></label><label>Satuan<input name="unit" value="<?= e($item['unit']) ?>" maxlength="20" required></label><label>Stok minimum<input type="number" name="min_stock" min="0" value="<?= (int) $item['min_stock'] ?>" required></label><button class="button button-small button-primary" type="submit">Simpan</button></form></details></div></td></tr><?php endforeach; ?></tbody></table></div></section>
    <section class="panel"><div class="panel-heading"><div><h2>Tambah item</h2><p>Stok awal 0; penambahan melalui proses restock.</p></div></div><form method="post" class="form-stack"><?= csrf_field() ?><input type="hidden" name="action" value="inventory_item_create"><label>Nama item<input name="name" maxlength="80" required></label><label>Jenis<select name="kind"><option value="minibar">Minibar</option><option value="amenity">Amenity</option></select></label><label>Satuan<input name="unit" maxlength="20" value="pcs" required></label><label>Stok minimum<input type="number" name="min_stock" min="0" value="0" required></label><button class="button button-primary" type="submit">Tambah item</button></form></section></div>
<?php elseif ($page === 'manager/rates'):
    $types = $pdo->query('SELECT id, name, base_rate FROM room_types WHERE is_active = 1 ORDER BY name')->fetchAll();
    $weekend = $pdo->query("SELECT room_type_id, rate FROM rate_rules WHERE rule_type = 'weekend' AND is_active = 1")->fetchAll();
    $weekendRates = [];
    foreach ($weekend as $rate) $weekendRates[(int) $rate['room_type_id']] = (int) $rate['rate'];
    ?>
    <section class="panel"><div class="panel-heading"><div><h2>Tarif dasar & akhir pekan</h2><p>Tarif berlaku saat malam inap dibukukan.</p></div></div><div class="table-wrap"><table><thead><tr><th>Tipe kamar</th><th>Tarif dasar</th><th>Tarif weekend</th><th></th></tr></thead><tbody><?php foreach ($types as $type): ?><tr><form method="post"><?= csrf_field() ?><input type="hidden" name="action" value="rate_update"><input type="hidden" name="room_type_id" value="<?= (int) $type['id'] ?>"><td><strong><?= e($type['name']) ?></strong></td><td><input type="number" name="base_rate" min="1000" value="<?= (int) $type['base_rate'] ?>" required></td><td><input type="number" name="weekend_rate" min="1000" value="<?= e($weekendRates[(int) $type['id']] ?? '') ?>" placeholder="Kosong = nonaktif"></td><td><button class="button button-small button-primary" type="submit">Simpan</button></td></form></tr><?php endforeach; ?></tbody></table></div></section>
    <section class="panel"><div class="panel-heading"><div><h2>Kalkulator uji tarif</h2><p>Tarif termurah dipakai bila weekend bertepatan dengan high season.</p></div></div><form method="get" class="filter-form"><input type="hidden" name="page" value="manager/rates"><select name="type"><?php foreach ($types as $type): ?><option value="<?= (int) $type['id'] ?>" <?= (int) ($_GET['type'] ?? 0) === (int) $type['id'] ? 'selected' : '' ?>><?= e($type['name']) ?></option><?php endforeach; ?></select><input type="date" name="from" value="<?= e((string) ($_GET['from'] ?? date('Y-m-d'))) ?>" required><input type="date" name="to" value="<?= e((string) ($_GET['to'] ?? date('Y-m-d', strtotime('+1 day')))) ?>" required><button class="button button-light" type="submit">Hitung tarif</button></form>
    <?php if (isset($_GET['from'], $_GET['to'], $_GET['type'])): try { $testNights = RateService::nights($pdo, (int) $_GET['type'], (string) $_GET['from'], (string) $_GET['to']); ?><div class="table-wrap"><table><thead><tr><th>Malam</th><th>Dasar tarif</th><th>Tarif</th></tr></thead><tbody><?php foreach ($testNights as $night): ?><tr><td><?= e(tanggal_id($night['date'], false)) ?></td><td><?= e(str_replace('_', ' ', $night['basis'])) ?></td><td><?= e(rupiah($night['rate'])) ?></td></tr><?php endforeach; ?></tbody></table></div><?php } catch (Throwable $exception) { ?><div class="notice notice-error"><?= e($exception->getMessage()) ?></div><?php } endif; ?></section>
<?php elseif ($page === 'manager/rates/seasons'):
    $seasons = $pdo->query(
        "SELECT rr.*, rt.name AS room_type_name FROM rate_rules rr
         JOIN room_types rt ON rt.id = rr.room_type_id
         WHERE rr.rule_type = 'high_season' ORDER BY rr.start_date DESC, rt.name"
    )->fetchAll();
    $types = $pdo->query('SELECT id, name FROM room_types WHERE is_active = 1 ORDER BY name')->fetchAll(); ?>
    <section class="panel"><div class="panel-heading"><div><h2>High season</h2><p>Aturan high season untuk satu tipe kamar tidak boleh saling tumpang tindih.</p></div></div><div class="table-wrap"><table><thead><tr><th>Nama</th><th>Tipe</th><th>Periode</th><th>Tarif per malam</th><th>Status</th><th>Aksi</th></tr></thead><tbody><?php foreach ($seasons as $season): ?><tr><td><?= e($season['name']) ?></td><td><?= e($season['room_type_name']) ?></td><td><?= e(tanggal_id($season['start_date'], false)) ?> - <?= e(tanggal_id($season['end_date'], false)) ?></td><td><?= e(rupiah($season['rate'])) ?></td><td><?= $season['is_active'] ? 'Aktif' : 'Nonaktif' ?></td><td><?php if ($season['is_active']): ?><form method="post" class="inline-form"><?= csrf_field() ?><input type="hidden" name="action" value="season_deactivate"><input type="hidden" name="season_id" value="<?= (int) $season['id'] ?>"><button class="button button-small button-light" type="submit">Nonaktifkan</button></form><details><summary class="text-link">Edit</summary><form method="post" class="season-edit-form"><?= csrf_field() ?><input type="hidden" name="action" value="season_update"><input type="hidden" name="season_id" value="<?= (int) $season['id'] ?>"><label>Nama<input name="name" value="<?= e($season['name']) ?>" maxlength="80" required></label><label>Tipe<select name="room_type_id"><?php foreach ($types as $type): ?><option value="<?= (int) $type['id'] ?>" <?= (int) $type['id'] === (int) $season['room_type_id'] ? 'selected' : '' ?>><?= e($type['name']) ?></option><?php endforeach; ?></select></label><label>Mulai<input type="date" name="start_date" value="<?= e($season['start_date']) ?>" required></label><label>Selesai<input type="date" name="end_date" value="<?= e($season['end_date']) ?>" required></label><label>Tarif<input type="number" name="rate" min="1000" value="<?= (int) $season['rate'] ?>" required></label><button class="button button-small button-primary" type="submit">Simpan perubahan</button></form></details><?php endif; ?></td></tr><?php endforeach; ?><?php if ($seasons === []): ?><tr><td colspan="6" class="empty-cell">Belum ada aturan high season.</td></tr><?php endif; ?></tbody></table></div></section>
    <section class="panel"><div class="panel-heading"><div><h2>Tambah high season</h2><p>Tarif rupiah bulat, minimal Rp 1.000.</p></div></div><form method="post" class="form-grid"><?= csrf_field() ?><input type="hidden" name="action" value="season_create"><label>Nama musim<input name="name" maxlength="80" required></label><label>Tipe kamar<select name="room_type_id" required><?php foreach ($types as $type): ?><option value="<?= (int) $type['id'] ?>"><?= e($type['name']) ?></option><?php endforeach; ?></select></label><label>Tanggal mulai<input type="date" name="start_date" required></label><label>Tanggal selesai<input type="date" name="end_date" required></label><label>Tarif per malam<input type="number" name="rate" min="1000" required></label><div><button class="button button-primary" type="submit">Tambah aturan</button></div></form></section>
<?php elseif ($page === 'manager/inventory' || $page === 'manager/inventory/restock'):
    $centralItems = $pdo->query('SELECT * FROM inventory_items WHERE is_active = 1 ORDER BY kind, name')->fetchAll();
    $minibarItems = $pdo->query("SELECT id, name, unit FROM inventory_items WHERE is_active = 1 AND kind = 'minibar' ORDER BY name")->fetchAll();
    $activeRooms = $pdo->query('SELECT id, room_number FROM rooms WHERE is_active = 1 ORDER BY room_number')->fetchAll();
    $roomStocks = $pdo->query(
        "SELECT r.room_number, r.floor, i.name, i.unit, s.qty
         FROM room_minibar_stock s JOIN rooms r ON r.id = s.room_id
         JOIN inventory_items i ON i.id = s.item_id
         WHERE r.is_active = 1 AND i.is_active = 1 AND i.kind = 'minibar'
         ORDER BY r.floor, r.room_number, i.name"
    )->fetchAll();
    ?>
    <div class="two-column"><section class="panel"><div class="panel-heading"><div><h2>Stok gudang pusat</h2><p>Item pada atau di bawah stok minimum disorot.</p></div></div><div class="table-wrap"><table><thead><tr><th>Item</th><th>Jenis</th><th>Stok pusat</th><th>Minimum</th><th>Satuan</th></tr></thead><tbody><?php foreach ($centralItems as $item): ?><tr class="<?= (int) $item['central_stock'] <= (int) $item['min_stock'] ? 'stock-low' : '' ?>"><td><strong><?= e($item['name']) ?></strong></td><td><?= e($item['kind']) ?></td><td><?= (int) $item['central_stock'] ?></td><td><?= (int) $item['min_stock'] ?></td><td><?= e($item['unit']) ?></td></tr><?php endforeach; ?></tbody></table></div></section>
    <section class="panel"><div class="panel-heading"><div><h2>Tambah stok pusat</h2><p>Restock barang masuk ke gudang utama.</p></div></div><form method="post" class="form-stack"><?= csrf_field() ?><input type="hidden" name="action" value="stock_restock"><label>Item<select name="item_id" required><?php foreach ($centralItems as $item): ?><option value="<?= (int) $item['id'] ?>"><?= e($item['name']) ?> (<?= e($item['unit']) ?>)</option><?php endforeach; ?></select></label><label>Jumlah masuk<input type="number" name="quantity" min="1" required></label><label>Catatan<input name="note" maxlength="255" required></label><button class="button button-primary" type="submit">Catat restock</button></form></section></div>
    <div class="two-column"><section class="panel"><div class="panel-heading"><div><h2>Transfer ke minibar kamar</h2><p>Stok pusat tidak boleh menjadi negatif.</p></div></div><form method="post" class="form-stack"><?= csrf_field() ?><input type="hidden" name="action" value="stock_transfer"><label>Item minibar<select name="item_id" required><?php foreach ($minibarItems as $item): ?><option value="<?= (int) $item['id'] ?>"><?= e($item['name']) ?> (<?= e($item['unit']) ?>)</option><?php endforeach; ?></select></label><label>Kamar<select name="room_id" required><?php foreach ($activeRooms as $room): ?><option value="<?= (int) $room['id'] ?>"><?= e($room['room_number']) ?></option><?php endforeach; ?></select></label><label>Jumlah transfer<input type="number" name="quantity" min="1" required></label><label>Catatan<input name="note" maxlength="255"></label><button class="button button-primary" type="submit">Transfer stok</button></form></section>
    <section class="panel"><div class="panel-heading"><div><h2>Penyesuaian stok</h2><p>Gunakan angka positif atau negatif dan tulis alasan.</p></div></div><form method="post" class="form-stack"><?= csrf_field() ?><input type="hidden" name="action" value="stock_adjust"><label>Lokasi<select name="location"><option value="central">Gudang pusat</option><option value="room">Minibar kamar</option></select></label><label>Item<select name="item_id" required><?php foreach ($centralItems as $item): ?><option value="<?= (int) $item['id'] ?>"><?= e($item['name']) ?> (<?= e($item['kind']) ?>)</option><?php endforeach; ?></select></label><label>Kamar (untuk minibar)<select name="room_id"><option value="0">Pilih bila lokasi kamar</option><?php foreach ($activeRooms as $room): ?><option value="<?= (int) $room['id'] ?>"><?= e($room['room_number']) ?></option><?php endforeach; ?></select></label><label>Perubahan jumlah<input type="number" name="delta" required></label><label>Alasan<input name="note" maxlength="255" required></label><button class="button button-primary" type="submit">Simpan penyesuaian</button></form></section></div>
    <section class="panel"><div class="panel-heading"><div><h2>Stok minibar per kamar</h2><p>Stok negatif ditandai merah sebagai indikasi belum sinkron.</p></div></div><div class="table-wrap"><table><thead><tr><th>Lantai</th><th>Kamar</th><th>Item</th><th>Stok</th><th>Satuan</th></tr></thead><tbody><?php foreach ($roomStocks as $stock): ?><tr class="<?= (int) $stock['qty'] < 0 ? 'stock-negative' : '' ?>"><td><?= (int) $stock['floor'] ?></td><td><?= e($stock['room_number']) ?></td><td><?= e($stock['name']) ?></td><td><?= (int) $stock['qty'] ?></td><td><?= e($stock['unit']) ?></td></tr><?php endforeach; ?><?php if ($roomStocks === []): ?><tr><td colspan="5" class="empty-cell">Belum ada stok minibar pada kamar.</td></tr><?php endif; ?></tbody></table></div></section>
<?php elseif ($page === 'manager/inventory/standards'):
    $standards = $pdo->query(
        'SELECT a.room_type_id, a.item_id, a.qty_per_checkout, rt.name AS room_type_name, i.name AS item_name, i.unit
         FROM amenity_standards a JOIN room_types rt ON rt.id = a.room_type_id
         JOIN inventory_items i ON i.id = a.item_id ORDER BY rt.name, i.name'
    )->fetchAll();
    $types = $pdo->query('SELECT id, name FROM room_types WHERE is_active = 1 ORDER BY name')->fetchAll();
    $amenities = $pdo->query("SELECT id, name, unit FROM inventory_items WHERE is_active = 1 AND kind = 'amenity' ORDER BY name")->fetchAll();
    ?>
    <section class="panel"><div class="panel-heading"><div><h2>Standar amenities per tipe kamar</h2><p>Jumlah item dipotong dari stok pusat pada setiap check-out.</p></div></div><div class="table-wrap"><table><thead><tr><th>Tipe kamar</th><th>Item</th><th>Jumlah / check-out</th><th></th></tr></thead><tbody><?php foreach ($standards as $standard): ?><tr><td><?= e($standard['room_type_name']) ?></td><td><?= e($standard['item_name']) ?></td><td><?= (int) $standard['qty_per_checkout'] ?> <?= e($standard['unit']) ?></td><td><form method="post"><?= csrf_field() ?><input type="hidden" name="action" value="amenity_standard_remove"><input type="hidden" name="room_type_id" value="<?= (int) $standard['room_type_id'] ?>"><input type="hidden" name="item_id" value="<?= (int) $standard['item_id'] ?>"><button class="button button-small button-light" type="submit">Hapus standar</button></form></td></tr><?php endforeach; ?><?php if ($standards === []): ?><tr><td colspan="4" class="empty-cell">Belum ada standar amenities.</td></tr><?php endif; ?></tbody></table></div></section>
    <section class="panel"><div class="panel-heading"><div><h2>Tambah atau ubah standar</h2><p>Data akan diperbarui bila kombinasi tipe dan item sudah ada.</p></div></div><form method="post" class="form-grid"><?= csrf_field() ?><input type="hidden" name="action" value="amenity_standard_save"><label>Tipe kamar<select name="room_type_id" required><?php foreach ($types as $type): ?><option value="<?= (int) $type['id'] ?>"><?= e($type['name']) ?></option><?php endforeach; ?></select></label><label>Item amenities<select name="item_id" required><?php foreach ($amenities as $item): ?><option value="<?= (int) $item['id'] ?>"><?= e($item['name']) ?> (<?= e($item['unit']) ?>)</option><?php endforeach; ?></select></label><label>Jumlah per check-out<input type="number" name="qty_per_checkout" min="1" required></label><div><button class="button button-primary" type="submit">Simpan standar</button></div></form></section>
<?php elseif ($page === 'manager/inventory/usage'):
    $movements = $pdo->query(
        'SELECT m.*, i.name AS item_name, i.unit, r.room_number, u.full_name AS actor
         FROM stock_movements m JOIN inventory_items i ON i.id = m.item_id
         LEFT JOIN rooms r ON r.id = m.room_id JOIN users u ON u.id = m.created_by
         ORDER BY m.id DESC LIMIT 100'
    )->fetchAll(); ?>
    <section class="panel"><div class="panel-heading"><div><h2>Riwayat pergerakan stok</h2><p>100 perubahan terakhir, termasuk konsumsi minibar dan amenities.</p></div></div><div class="table-wrap"><table><thead><tr><th>Waktu</th><th>Item</th><th>Pergerakan</th><th>Delta pusat</th><th>Kamar</th><th>Delta kamar</th><th>Petugas</th><th>Catatan</th></tr></thead><tbody><?php foreach ($movements as $movement): ?><tr><td><?= e(tanggal_id($movement['created_at'])) ?></td><td><?= e($movement['item_name']) ?></td><td><?= e(str_replace('_', ' ', $movement['movement_type'])) ?></td><td><?= (int) $movement['central_delta'] ?> <?= e($movement['unit']) ?></td><td><?= e($movement['room_number'] ?? '-') ?></td><td><?= (int) $movement['room_delta'] ?> <?= e($movement['unit']) ?></td><td><?= e($movement['actor']) ?></td><td><?= e($movement['note']) ?></td></tr><?php endforeach; ?><?php if ($movements === []): ?><tr><td colspan="8" class="empty-cell">Belum ada pergerakan stok.</td></tr><?php endif; ?></tbody></table></div></section>
<?php elseif ($page === 'manager/audit-log'):
    $logs = $pdo->query('SELECT created_at, username, user_role, action, entity_type, entity_id, description FROM audit_logs ORDER BY id DESC LIMIT 100')->fetchAll(); ?>
    <section class="panel"><div class="panel-heading"><div><h2>Aktivitas terbaru</h2><p>Log bersifat append-only. Menampilkan 100 peristiwa terakhir.</p></div></div><div class="table-wrap"><table><thead><tr><th>Waktu</th><th>Pengguna</th><th>Aksi</th><th>Entitas</th><th>Deskripsi</th></tr></thead><tbody><?php foreach ($logs as $log): ?><tr><td><?= e(tanggal_id($log['created_at'])) ?></td><td><?= e($log['username'] ?? '—') ?><small class="cell-sub"><?= e($log['user_role'] ?? '') ?></small></td><td class="mono"><?= e($log['action']) ?></td><td><?= e($log['entity_type'] ?? '') ?> <?= e($log['entity_id'] ?? '') ?></td><td><?= e($log['description'] ?? '') ?></td></tr><?php endforeach; ?><?php if ($logs === []): ?><tr><td colspan="5" class="empty-cell">Belum ada aktivitas.</td></tr><?php endif; ?></tbody></table></div></section>
<?php else: ?>
    <section class="empty-state"><h2>Fitur belum tersedia</h2><p>Rute ini belum diaktifkan pada build ini.</p></section>
<?php endif;

require __DIR__ . '/../views/partials/footer.php';
