# Pengalamatan IPv4 tanpa Tebakan

Alamat IPv4 adalah bilangan 32 bit yang ditulis sebagai empat oktet desimal. Titik pemisah membantu manusia membacanya. Router memprosesnya dalam bentuk biner; Anda pun perlu memahami bentuk tersebut ketika hasil konfigurasi tidak sesuai harapan.

## Bilangan biner dalam satu halaman

Setiap oktet terdiri atas delapan bit dengan nilai tempat berikut:

| 128 | 64 | 32 | 16 | 8 | 4 | 2 | 1 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 1 | 0 | 0 | 0 | 0 | 0 | 0 |

`11000000` bernilai `128 + 64 = 192`. Berlatihlah mengonversi delapan nilai umum berikut hingga Anda dapat melakukannya tanpa melihat tabel:

| Desimal | Biner |
| --- | --- |
| 128 | 10000000 |
| 192 | 11000000 |
| 224 | 11100000 |
| 240 | 11110000 |
| 248 | 11111000 |
| 252 | 11111100 |
| 254 | 11111110 |
| 255 | 11111111 |

## Panjang prefiks dan subnet mask

Subnet mask terdiri atas rangkaian bit 1 yang diikuti rangkaian bit 0. Jumlah bit 1 disebut **panjang prefiks**.

| Prefiks | Mask | Ukuran blok pada oktet terakhir |
| --- | --- | --- |
| /24 | 255.255.255.0 | 256 alamat |
| /25 | 255.255.255.128 | 128 alamat |
| /26 | 255.255.255.192 | 64 alamat |
| /27 | 255.255.255.224 | 32 alamat |
| /28 | 255.255.255.240 | 16 alamat |
| /29 | 255.255.255.248 | 8 alamat |
| /30 | 255.255.255.252 | 4 alamat |

**Ukuran blok** adalah `256 - oktet terakhir yang bukan 255`. Untuk `255.255.255.224`, ukuran bloknya 32. Dengan demikian, subnet dimulai pada 0, 32, 64, 96, dan seterusnya pada oktet terakhir.

> [!TIP]
> Jika Anda dapat mengurangkan angka dari 256, Anda dapat menghitung subnet. Selebihnya adalah pencatatan.

## Alamat network, broadcast, dan host yang dapat digunakan

Untuk sebuah subnet:

- **Alamat network** — semua bit host bernilai 0. Alamat ini tidak diberikan kepada perangkat.
- **Alamat broadcast** — semua bit host bernilai 1. Paket yang dikirim ke alamat ini diteruskan ke semua host dalam subnet.
- **Host yang dapat digunakan** — `2^jumlah bit host - 2` untuk subnet konvensional.

Contoh: `192.168.10.0/26`

| Item | Nilai |
| --- | --- |
| Mask | 255.255.255.192 |
| Ukuran blok | 64 |
| Network | 192.168.10.0 |
| Host pertama | 192.168.10.1 |
| Host terakhir | 192.168.10.62 |
| Broadcast | 192.168.10.63 |
| Host yang dapat digunakan | 62 |

Subnet berikutnya adalah `192.168.10.64/26`, lalu `.128`, kemudian `.192`.

> [!NOTE]
> Perangkat modern sering menggunakan `/31` untuk link point-to-point. Konfigurasi ini menyediakan dua alamat tanpa alamat broadcast, tetapi beberapa platform lama masih memerlukan `/30`. Pastikan Anda mengetahui konvensi yang didukung platform.

## Rentang publik, privat, dan khusus

| Rentang | Fungsi |
| --- | --- |
| 10.0.0.0/8 | Privat |
| 172.16.0.0/12 | Privat (172.16.0.0 – 172.31.255.255) |
| 192.168.0.0/16 | Privat |
| 169.254.0.0/16 | Link-local (APIPA) |
| 127.0.0.0/8 | Loopback |
| 0.0.0.0/0 | Rute default atau “semua” bergantung konteks |
| 224.0.0.0/4 | Multicast |
| 240.0.0.0/4 | Dicadangkan |

Alamat privat tidak dapat dirutekan melalui internet publik. Router perbatasan harus menerjemahkannya, biasanya menggunakan NAT; jika tidak, paket akan dibuang oleh jaringan hulu.

## Perencanaan alamat yang siap digunakan

Rencana yang dapat diterapkan menjawab empat pertanyaan berikut sebelum konfigurasi port dilakukan:

1. **Berapa banyak lokasi?** Cadangkan satu blok untuk setiap lokasi agar VPN atau link WAN di masa mendatang tidak mengharuskan perubahan alamat.
2. **Berapa banyak subnet per lokasi?** Sertakan jaringan manajemen, suara, tamu, IoT, dan VLAN transit.
3. **Berapa jumlah host saat ini dan dua tahun mendatang?** Gandakan jumlah saat ini sebelum membulatkan ukuran subnet.
4. **Siapa yang bertanggung jawab atas dokumentasi?** Rencana alamat yang hanya tersimpan di tiket pada akhirnya akan hilang.

Contoh rencana untuk satu kantor cabang:

| VLAN | Fungsi | Subnet | Gateway |
| --- | --- | --- | --- |
| 10 | Manajemen | 10.10.10.0/24 | 10.10.10.1 |
| 20 | Jaringan kabel staf | 10.10.20.0/23 | 10.10.20.1 |
| 30 | Suara | 10.10.30.0/24 | 10.10.30.1 |
| 40 | Tamu | 10.10.40.0/24 | 10.10.40.1 |
| 50 | IoT | 10.10.50.0/25 | 10.10.50.1 |
| 99 | Transit ke firewall | 10.10.99.0/30 | 10.10.99.1 |

Rentang yang tidak digunakan memang disengaja. VLAN baru di antara 10 dan 20 dapat menggunakan 10.10.11.0/24 tanpa mengubah alamat yang sudah ada.

## Kesalahan yang umum terjadi

- **Menggunakan alamat network atau broadcast pada host.** Konfigurasi mungkin terlihat berfungsi pada sebagian sistem, tetapi dapat gagal tanpa pola yang jelas pada sistem lain.
- **Subnet yang tumpang tindih** antar-VPN atau antarlokasi. Tumpang tindih sulit dibereskan kemudian; rancang agar hal ini tidak terjadi sejak awal.
- **Menggunakan /24 untuk link point-to-point.** Konfigurasi tetap dapat berfungsi, tetapi memboroskan 254 alamat dan meningkatkan risiko penggunaan alamat yang tidak disengaja pada link tersebut.
- **Melupakan subnet manajemen.** Saat akses out-of-band dibutuhkan, Anda akan berharap subnet ini sudah direncanakan.

## Uji pemahaman

- Berapa alamat broadcast untuk `172.20.5.130/27`?
- Berapa jumlah host yang dapat digunakan pada `10.4.0.0/22`?
- Sebuah host dikonfigurasi dengan `192.168.1.100/24` dan gateway `192.168.1.200`. Mengapa host tersebut mungkin tetap tidak dapat mengakses web?
- Di antara `172.15.1.1`, `172.16.1.1`, dan `172.32.1.1`, alamat mana yang termasuk rentang privat?

> [!EXAM]
> Soal dapat memberikan alamat dan prefiks, lalu meminta alamat network, broadcast, atau rentang host yang dapat digunakan. Berlatihlah hingga Anda dapat menjawab berdasarkan ukuran blok tanpa menghitung setiap bit.
