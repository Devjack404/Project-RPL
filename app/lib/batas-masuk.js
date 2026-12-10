// Penghitung login gagal (G1 5.4): dikunci setelah `maks` kali gagal dalam `jendelaMs`.
// Dipakai login staf (per nama pengguna) dan login Pemuda (per kode peserta, REQ-F06 kriteria 3).
// Disimpan di memori proses: hilang bila server dimulai ulang dan tidak dibagi antarproses
// (cukup untuk satu server desa; lihat README "Celah yang diketahui").

class BatasGagal {
  /** @param {{ maks: number, jendelaMs: number }} opsi */
  constructor({ maks, jendelaMs }) {
    this.maks = maks;
    this.jendelaMs = jendelaMs;
    this.gagal = new Map(); // kunci → [waktu gagal]
    this.bersihTerakhir = 0;
  }

  #segar(kunci, now) {
    const daftar = (this.gagal.get(kunci) || []).filter((t) => now - t < this.jendelaMs);
    if (daftar.length) this.gagal.set(kunci, daftar);
    else this.gagal.delete(kunci);
    return daftar;
  }

  /** Hapus catatan yang sudah lewat jendela (paling sering sekali per jendela/15). */
  #bersihkan(now) {
    if (now - this.bersihTerakhir < this.jendelaMs / 15) return;
    this.bersihTerakhir = now;
    for (const kunci of [...this.gagal.keys()]) this.#segar(kunci, now);
  }

  terkunci(kunci, now = Date.now()) {
    this.#bersihkan(now);
    return this.#segar(kunci, now).length >= this.maks;
  }

  catatGagal(kunci, now = Date.now()) {
    const daftar = this.#segar(kunci, now);
    daftar.push(now);
    this.gagal.set(kunci, daftar);
  }

  berhasil(kunci) {
    this.gagal.delete(kunci);
  }
}

module.exports = { BatasGagal };
