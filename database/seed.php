<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

require __DIR__ . '/../app/bootstrap.php';

$pdo->beginTransaction();
try {
    if ((int) $pdo->query("SELECT COUNT(*) FROM users WHERE username = 'admin'")->fetchColumn() > 0) {
        throw new RuntimeException('Database sudah memiliki akun admin; seed dibatalkan agar data operasional tidak tertimpa.');
    }
    $profile = $pdo->prepare(
        "INSERT INTO hotel_profile (id, name, address, phone, invoice_footer)
         VALUES (1, 'Hotel Nusantara', 'Jl. Merdeka No. 1, Jakarta', '021-5550000', 'Terima kasih atas kunjungan Anda.')
         ON DUPLICATE KEY UPDATE id = id"
    );
    $profile->execute();

    $users = [
        ['admin', 'Administrator SIMHOTEL', 'admin', 'Admin#12345'],
        ['resepsionis1', 'Resepsionis Demo', 'receptionist', 'Resepsionis#123'],
        ['manajer1', 'Manajer Demo', 'manager', 'Manajer#123'],
    ];
    $userInsert = $pdo->prepare(
        'INSERT INTO users (username, full_name, role, password_hash, must_change_password)
         VALUES (:username, :name, :role, :hash, 1)
         ON DUPLICATE KEY UPDATE username = VALUES(username)'
    );
    foreach ($users as [$username, $name, $role, $password]) {
        $userInsert->execute([
            'username' => $username,
            'name' => $name,
            'role' => $role,
            'hash' => password_hash($password, PASSWORD_DEFAULT),
        ]);
    }

    $roomTypes = [
        'Standard' => ['capacity' => 2, 'base' => 350000, 'weekend' => 400000, 'season' => 450000, 'description' => 'Kamar nyaman untuk dua orang.'],
        'Superior' => ['capacity' => 2, 'base' => 450000, 'weekend' => 500000, 'season' => 550000, 'description' => 'Kamar dengan ruang dan fasilitas tambahan.'],
        'Deluxe' => ['capacity' => 3, 'base' => 600000, 'weekend' => 650000, 'season' => 700000, 'description' => 'Kamar luas dengan fasilitas premium.'],
        'Suite' => ['capacity' => 4, 'base' => 1000000, 'weekend' => 1100000, 'season' => 1200000, 'description' => 'Kamar suite dengan ruang keluarga.'],
    ];
    $typeInsert = $pdo->prepare(
        'INSERT INTO room_types (name, description, capacity, base_rate)
         VALUES (:name, :description, :capacity, :rate)
         ON DUPLICATE KEY UPDATE description = VALUES(description), capacity = VALUES(capacity), base_rate = VALUES(base_rate)'
    );
    foreach ($roomTypes as $name => $values) {
        $typeInsert->execute([
            'name' => $name,
            'description' => $values['description'],
            'capacity' => $values['capacity'],
            'rate' => $values['base'],
        ]);
        $typeIds[$name] = (int) $pdo->lastInsertId();
        if ($typeIds[$name] === 0) {
            $lookup = $pdo->prepare('SELECT id FROM room_types WHERE name = :name');
            $lookup->execute(['name' => $name]);
            $typeIds[$name] = (int) $lookup->fetchColumn();
        }
    }

    $weekendQuery = $pdo->prepare(
        "SELECT id FROM rate_rules WHERE room_type_id = :type AND rule_type = 'weekend' AND is_active = 1 LIMIT 1"
    );
    $weekendInsert = $pdo->prepare(
        "INSERT INTO rate_rules (room_type_id, rule_type, name, rate, is_active)
         VALUES (:type, 'weekend', 'Tarif akhir pekan', :rate, 1)"
    );
    $weekendUpdate = $pdo->prepare('UPDATE rate_rules SET rate = :rate WHERE id = :id');
    $seasonInsert = $pdo->prepare(
        "INSERT INTO rate_rules (room_type_id, rule_type, name, start_date, end_date, rate, is_active)
         VALUES (:type, 'high_season', 'Libur Akhir Tahun', '2026-12-20', '2027-01-03', :rate, 1)"
    );
    foreach ($roomTypes as $name => $values) {
        $weekendQuery->execute(['type' => $typeIds[$name]]);
        $weekendId = $weekendQuery->fetchColumn();
        if ($weekendId === false) {
            $weekendInsert->execute(['type' => $typeIds[$name], 'rate' => $values['weekend']]);
        } else {
            $weekendUpdate->execute(['rate' => $values['weekend'], 'id' => $weekendId]);
        }
        $exists = $pdo->prepare(
            "SELECT id FROM rate_rules WHERE room_type_id = :type AND rule_type = 'high_season'
             AND name = 'Libur Akhir Tahun' AND start_date = '2026-12-20' AND end_date = '2027-01-03'"
        );
        $exists->execute(['type' => $typeIds[$name]]);
        if ($exists->fetchColumn() === false) {
            $seasonInsert->execute(['type' => $typeIds[$name], 'rate' => $values['season']]);
        }
    }

    $roomInsert = $pdo->prepare(
        'INSERT INTO rooms (room_number, room_type_id, floor)
         VALUES (:number, :type, :floor)
         ON DUPLICATE KEY UPDATE room_number = VALUES(room_number)'
    );
    $roomGroups = [
        'Standard' => array_merge(range(101, 110), range(201, 210)),
        'Superior' => array_merge(range(301, 310), range(401, 405)),
        'Deluxe' => array_merge(range(406, 410), range(501, 505)),
        'Suite' => range(506, 510),
    ];
    foreach ($roomGroups as $name => $numbers) {
        foreach ($numbers as $number) {
            $roomInsert->execute([
                'number' => (string) $number,
                'type' => $typeIds[$name],
                'floor' => (int) floor($number / 100),
            ]);
        }
    }

    $items = [
        'Air mineral' => ['minibar', 'botol', 100, 10],
        'Snack' => ['minibar', 'bungkus', 100, 10],
        'Sabun' => ['amenity', 'pcs', 200, 20],
        'Sampo' => ['amenity', 'botol', 200, 20],
        'Handuk kecil' => ['amenity', 'pcs', 100, 10],
    ];
    $itemInsert = $pdo->prepare(
        'INSERT INTO inventory_items (name, kind, unit, central_stock, min_stock)
         VALUES (:name, :kind, :unit, :stock, :minimum)
         ON DUPLICATE KEY UPDATE kind = VALUES(kind), unit = VALUES(unit), min_stock = VALUES(min_stock)'
    );
    foreach ($items as $name => [$kind, $unit, $stock, $minimum]) {
        $itemInsert->execute(['name' => $name, 'kind' => $kind, 'unit' => $unit, 'stock' => $stock, 'minimum' => $minimum]);
        $lookup = $pdo->prepare('SELECT id FROM inventory_items WHERE name = :name');
        $lookup->execute(['name' => $name]);
        $itemIds[$name] = (int) $lookup->fetchColumn();
    }

    $serviceInsert = $pdo->prepare(
        'INSERT INTO services (name, category, price, is_open_price, inventory_item_id)
         SELECT :name, :category, :price, :open_price, :item
         WHERE NOT EXISTS (SELECT 1 FROM services WHERE name = :existing)'
    );
    $serviceRows = [
        ['Laundry per kg', 'laundry', 25000, 0, null],
        ['Air mineral', 'minibar', 15000, 0, $itemIds['Air mineral']],
        ['Teh sachet', 'minibar', 10000, 0, $itemIds['Snack']],
        ['Snack', 'minibar', 20000, 0, $itemIds['Snack']],
        ['Denda kehilangan kunci', 'fine', 0, 1, null],
        ['Denda kerusakan', 'fine', 0, 1, null],
    ];
    foreach ($serviceRows as [$name, $category, $price, $openPrice, $itemId]) {
        $serviceInsert->execute([
            'name' => $name,
            'category' => $category,
            'price' => $price,
            'open_price' => $openPrice,
            'item' => $itemId,
            'existing' => $name,
        ]);
    }

    $standardInsert = $pdo->prepare(
        'INSERT INTO amenity_standards (room_type_id, item_id, qty_per_checkout) VALUES (:type, :item, :qty)
         ON DUPLICATE KEY UPDATE qty_per_checkout = VALUES(qty_per_checkout)'
    );
    foreach ($roomTypes as $name => $_) {
        $standardInsert->execute(['type' => $typeIds[$name], 'item' => $itemIds['Sabun'], 'qty' => 1]);
        $standardInsert->execute(['type' => $typeIds[$name], 'item' => $itemIds['Sampo'], 'qty' => 1]);
        $standardInsert->execute(['type' => $typeIds[$name], 'item' => $itemIds['Handuk kecil'], 'qty' => $name === 'Standard' ? 1 : 2]);
    }

    $pdo->commit();
    echo "Seed SIMHOTEL selesai.\n";
    echo "Akun awal: admin / Admin#12345 (wajib ganti password).\n";
    echo "Akun demo: resepsionis1 / Resepsionis#123, manajer1 / Manajer#123 (wajib ganti password).\n";
} catch (Throwable $exception) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    throw $exception;
}
