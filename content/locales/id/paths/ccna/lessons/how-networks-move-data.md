# Cara Jaringan Mengirimkan Data

Dua komputer yang terhubung ke kabel yang sama tidak memerlukan diagram untuk berkomunikasi. Keduanya memerlukan format yang disepakati, alamat, dan aturan tentang perangkat yang boleh berbicara berikutnya. Prinsip lain dalam jaringan berkembang dari tiga gagasan tersebut.

## Dua model jaringan

Model OSI adalah kerangka pembelajaran dengan tujuh lapisan. Model TCP/IP adalah tumpukan protokol yang benar-benar diterapkan oleh sistem operasi. Keduanya tidak sepenuhnya sejajar seperti yang sering digambarkan dalam diagram ujian.

| Lapisan OSI | Fungsi | Unit data umum | Contoh |
| --- | --- | --- | --- |
| 7 Application | Layanan yang diminta pengguna | Data | HTTP, DNS |
| 6 Presentation | Pengodean dan enkripsi | Data | TLS, UTF-8 |
| 5 Session | Status percakapan | Data | Sesi RPC |
| 4 Transport | Pengiriman antarproses | Segmen / datagram | TCP, UDP |
| 3 Network | Pengalamatan logis dan routing | Paket | IPv4, IPv6 |
| 2 Data link | Pengiriman lokal melalui suatu link | Frame | Ethernet, Wi-Fi |
| 1 Physical | Bit yang dikirim melalui media | Bit | Tembaga, serat optik, radio |

> [!NOTE]
> Pertanyaan dukungan teknis seperti “masalahnya di lapisan 2 atau 3?” pada dasarnya menanyakan apakah frame dapat mencapai perangkat berikutnya atau alamatnya keliru. Pahami makna diagnostiknya, bukan hanya nomornya.

## Proses enkapsulasi

Saat browser membuka halaman:

1. **Application** menyusun permintaan HTTP.
2. **Transport** membungkusnya dalam segmen TCP, lalu menambahkan port sumber dan tujuan serta nomor urut.
3. **Network** membungkus segmen itu dalam paket IP, lalu menambahkan alamat IP sumber dan tujuan serta TTL.
4. **Data link** membungkus paket tersebut dalam frame Ethernet, lalu menambahkan alamat MAC sumber dan tujuan serta frame check sequence.
5. **Physical** mengubah frame menjadi sinyal.

Setiap lapisan menambahkan header di depan payload. Di perangkat penerima, setiap lapisan melepas header miliknya dan meneruskan payload ke lapisan di atasnya. Proses saat data dikirim disebut **enkapsulasi**, sedangkan proses saat data diterima disebut **dekapsulasi**.

```
Permintaan HTTP
  └─ Header TCP | Permintaan HTTP
       └─ Header IPv4 | Header TCP | Permintaan HTTP
            └─ Header Ethernet | Header IPv4 | Header TCP | Permintaan HTTP | FCS
```

## Fungsi setiap alamat

Alamat IP menjawab **di mana jaringan tujuan berada**. Alamat MAC menjawab **perangkat mana pada link ini yang harus menerima frame berikutnya**.

Perbedaan tersebut menjelaskan beberapa hal penting:

- Host yang mengirim data ke subnet lain **tidak** menaruh alamat MAC host jarak jauh di dalam frame. Host menggunakan alamat MAC default gateway pada frame dan alamat IP jarak jauh pada paket.
- Router mengganti header frame pada setiap hop, tetapi alamat IP sumber dan tujuan biasanya tetap sama dari awal hingga akhir.
- ARP memetakan “IP next-hop” ke “MAC next-hop”. Tanpa ARP, host mengetahui tujuan yang ingin dicapai, tetapi tidak mengetahui perangkat yang harus menerima frame secara langsung.

> [!TIP]
> Gunakan `show ip arp` dan `show mac address-table` secara bersamaan. Jika alamat MAC tujuan tidak ada dalam tabel, masalahnya bersifat lokal. Jika alamat MAC tersedia tetapi jalur IP keliru, periksa lapisan 3.

## TCP dan UDP secara ringkas

**TCP** berorientasi koneksi, menjaga urutan data, dan mengirim ulang data yang hilang. TCP memulai koneksi melalui three-way handshake: SYN, SYN-ACK, ACK. TCP lazim digunakan untuk web, transfer berkas, dan komunikasi yang tidak boleh kehilangan data.

**UDP** tidak berorientasi koneksi. UDP tidak mengurutkan, mengakui, atau mengirim ulang data. UDP lazim digunakan untuk permintaan DNS, suara, dan video, ketika paket yang terlambat dapat lebih merugikan daripada paket yang hilang.

| Properti | TCP | UDP |
| --- | --- | --- |
| Koneksi | Memerlukan handshake | Tidak ada |
| Jaminan pengiriman | Ya, melalui ACK dan pengiriman ulang | Tidak |
| Urutan data | Ya | Tidak |
| Ukuran header | Minimal 20 byte | 8 byte |
| Penggunaan umum | HTTPS, SSH, lalu lintas basis data | DNS, DHCP, RTP, SNMP trap |

> [!IMPORTANT]
> Pernyataan “UDP lebih cepat” hanya benar karena UDP melakukan lebih sedikit pekerjaan. Jika aplikasi memerlukan keandalan melalui UDP, aplikasi tersebut harus membangunnya sendiri. DNS menggunakan percobaan ulang, sedangkan QUIC menyediakan mekanisme stream sendiri.

## Port dan socket

Socket adalah pasangan alamat IP dan port. Port mengidentifikasi proses, bukan perangkat.

| Port | Protokol | Layanan |
| --- | --- | --- |
| 22 | TCP | SSH |
| 53 | UDP/TCP | DNS |
| 67/68 | UDP | Server/klien DHCP |
| 80 | TCP | HTTP |
| 123 | UDP | NTP |
| 443 | TCP | HTTPS |
| 161/162 | UDP | SNMP |

Server web yang mendengarkan pada `10.0.0.10:443` dapat melayani banyak klien sekaligus karena setiap koneksi diidentifikasi oleh empat nilai: IP sumber, port sumber, IP tujuan, dan port tujuan.

## Jalur yang ditempuh paket

Gunakan daftar periksa berikut saat menangani laporan “server tidak dapat dijangkau”:

1. **Link**: apakah antarmuka aktif dan kabel atau koneksi radio berfungsi?
2. **Subnet lokal**: apakah host menggunakan subnet mask yang benar dan dapat melakukan ARP untuk gateway?
3. **Default gateway**: apakah router memiliki rute kembali ke sumber?
4. **Forwarding**: apakah setiap hop memiliki rute ke tujuan dan apakah ada perangkat yang menyaring lalu lintas?
5. **Transport**: apakah port terbuka dan layanan sedang mendengarkan?
6. **Resolusi nama**: jika IP dapat dijangkau tetapi nama tidak, periksa resolusi DNS, bukan routing.

## Uji pemahaman

- Lapisan mana yang menambahkan TTL, dan apa fungsinya?
- Mengapa alamat MAC tujuan pada frame berubah di setiap hop yang melewati router, sedangkan alamat IP tujuan biasanya tidak berubah?
- Pengguna dapat melakukan ping ke `8.8.8.8`, tetapi tidak ke `example.com`. Lapisan atau layanan mana yang perlu diperiksa terlebih dahulu?

> [!EXAM]
> Anda mungkin diminta membaca deskripsi packet capture, lalu menyebutkan lapisan, jenis alamat, dan perangkat berikutnya yang memproses frame. Soal CCNA biasanya menguji urutan kejadian, bukan definisi yang berdiri sendiri.
