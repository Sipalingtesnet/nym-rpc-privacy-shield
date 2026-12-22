# Nym RPC Privacy Shield — BSC Testnet

Demo BNB Privacy Hackathon (Nym track). Query RPC BSC testnet (chainId 97)
read-only: Direct vs lewat Nym mixnet. Tunnel jalan di browser pengguna
sendiri (WASM + Web Worker via `@nymproject/mix-fetch`), bukan di server demo.
Tanpa private key, tanpa transaksi, tanpa wallet.

## Klaim (dibatasi persis)

Pada flow IP echo dan RPC mode Private, setelah tunnel naik, IP asli
pengguna tidak terlihat server tujuan. Bukan klaim seluruh app bebas
bocor, bukan anonimitas total.

## Batasan jujur

- Setup tunnel 37–138 detik (warm-up sejak halaman dibuka).
- Bootstrap (nym-api + gateway masuk), aset UI, dan DNS bootstrap tetap
  koneksi biasa: IP terlihat server demo, nym-api, dan gateway masuk.
- DNS tujuan mode Private via DNS-over-HTTPS di dalam tunnel; belum
  diuji dengan tangkapan DNS mentah.
- Cover traffic + Poisson dimatikan demi latensi.
- Alamat wallet yang di-query, isi query, dan timing tetap terlihat
  server RPC di kedua mode.
- WebRTC/IPv6 dan RPC wallet extension di luar cakupan demo.
- Kalau tunnel gagal, mode Private dibatalkan (fail-closed), tidak
  fallback diam-diam ke koneksi biasa.

Vendor bundle `@nymproject/mix-fetch` 3.1.2 / `mix-tunnel` (~18 MB)
disajikan apa adanya dari paket resmi.
