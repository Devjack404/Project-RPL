// Galat aplikasi dengan kode tetap (G1 5.5). Pesan untuk pengguna, tanpa NIK.
class AppError extends Error {
  /**
   * @param {number} status kode HTTP
   * @param {string} kode contoh ERR_INVALID_NIK
   * @param {string} pesan kalimat untuk layar
   * @param {{ field?: string, fields?: Record<string,string> }} [rinci]
   */
  constructor(status, kode, pesan, rinci = {}) {
    super(pesan);
    this.status = status;
    this.kode = kode;
    this.field = rinci.field;
    this.fields = rinci.fields;
  }
}

module.exports = { AppError };
