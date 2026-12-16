// PDF "Surat Keterangan Hasil Pelatihan DayaMuda" (REQ-D06, E-08). Fungsi murni: data → Buffer PDF.
// Memakai pdfkit dengan font standar PDF (Helvetica), tanpa peramban headless dan tanpa berkas font.
// Aturan isi (G1 REQ-D06 kriteria 3): kata "sertifikat" tidak dipakai sebagai nama dokumen; satu-satunya
// kemunculannya ada di kalimat wajib PENAFIAN. NIK tidak pernah dicetak (REQ-N01).
const PDFDocument = require('pdfkit');
const { formatTanggalPanjang } = require('./waktu');

const JUDUL = 'Surat Keterangan Hasil Pelatihan';
const NAMA_DOKUMEN = `${JUDUL} DayaMuda`;
const PENAFIAN = 'Dokumen internal Karang Taruna, bukan sertifikat kompetensi.';
const WARNA_UTAMA = '#6750A4'; // seed M3 aplikasi
const WARNA_TEKS = '#1D1B20';
const WARNA_SEKUNDER = '#49454E';

/** "82.50" → "82,50" */
const angkaId = (nilai) => String(nilai).replace('.', ',');

/** Nama berkas unduhan, contoh Surat-Keterangan-Hasil-Pelatihan-SKHP-DM-2026-0001.pdf */
const namaBerkas = (nomor) => `Surat-Keterangan-Hasil-Pelatihan-${nomor.replace(/[^A-Za-z0-9]+/g, '-')}.pdf`;

/**
 * @param {{
 *   nomor: string, tanggalTerbit: string, desa: string,
 *   penyelenggara?: { nama: string, alamat?: string, vin?: string },  // REQ-F09 (config/desa.js)
 *   peserta: { nama: string, dusunRw: string },
 *   kelas: { nama: string, jenis: string, mulai: string, selesai: string },
 *   jpSesi: number[], totalJp: number, hadir: number, nilai: string,
 *   disahkan: { pada: string, oleh: string },
 * }} d tanggal dalam bentuk 'YYYY-MM-DD'
 * @returns {Promise<Buffer>}
 */
function buatPdfSurat(d) {
  return new Promise((resolve, reject) => {
    const terbit = new Date(`${d.tanggalTerbit}T00:00:00Z`);
    const pny = d.penyelenggara || { nama: `Karang Taruna ${d.desa}` };
    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: 56, bottom: 56, left: 64, right: 64 },
      info: {
        Title: `${NAMA_DOKUMEN} ${d.nomor}`,
        Subject: PENAFIAN,
        Author: pny.nama,
        Creator: 'DayaMuda',
        Producer: 'DayaMuda',
        // Tanggal tetap (= tanggal terbit) agar PDF yang dibuat ulang isinya sama.
        CreationDate: terbit,
        ModDate: terbit,
      },
    });
    const bagian = [];
    doc.on('data', (b) => bagian.push(b));
    doc.on('end', () => resolve(Buffer.concat(bagian)));
    doc.on('error', reject);

    const kiri = doc.page.margins.left;
    const lebar = doc.page.width - kiri - doc.page.margins.right;

    // ---- Kop ----
    doc.fillColor(WARNA_UTAMA).font('Helvetica-Bold').fontSize(15)
      .text(pny.nama.toUpperCase(), { align: 'center' });
    doc.fillColor(WARNA_SEKUNDER).font('Helvetica').fontSize(10)
      .text('Program Pelatihan Keterampilan Pemuda Desa DayaMuda', { align: 'center' });
    // Alamat dan VIN dari profil penyelenggara; yang kosong tidak dicetak (REQ-F09 kriteria 1).
    const identitas = [pny.alamat, pny.vin ? `VIN ${pny.vin}` : ''].filter(Boolean).join(' · ');
    if (identitas) doc.fontSize(9).text(identitas, { align: 'center' });
    doc.moveDown(0.6);
    doc.moveTo(kiri, doc.y).lineTo(kiri + lebar, doc.y).lineWidth(1.5).strokeColor(WARNA_UTAMA).stroke();
    doc.moveDown(1.4);

    // ---- Judul dan nomor registrasi ----
    doc.fillColor(WARNA_TEKS).font('Helvetica-Bold').fontSize(14).text(JUDUL.toUpperCase(), { align: 'center' });
    doc.font('Helvetica').fontSize(11).text(`Nomor registrasi: ${d.nomor}`, { align: 'center' });
    doc.moveDown(1.6);

    const paragraf = (teks) => { doc.font('Helvetica').fontSize(11).fillColor(WARNA_TEKS).text(teks, { align: 'justify', lineGap: 2 }); };
    const baris = (label, isi, tebal = false) => {
      const y = doc.y;
      doc.font('Helvetica').fontSize(11).fillColor(WARNA_SEKUNDER).text(label, kiri + 16, y, { width: 150 });
      const yLabel = doc.y;
      doc.fillColor(WARNA_TEKS).font(tebal ? 'Helvetica-Bold' : 'Helvetica')
        .text(`:  ${isi}`, kiri + 170, y, { width: lebar - 170 });
      doc.y = Math.max(yLabel, doc.y) + 3;
      doc.x = kiri;
    };

    paragraf(`Pengurus inti Karang Taruna ${d.desa} menerangkan bahwa:`);
    doc.moveDown(0.6);
    baris('Nama', d.peserta.nama, true);
    baris('Dusun/RW', `${d.peserta.dusunRw}, ${d.desa}`);
    doc.moveDown(0.6);
    paragraf('telah mengikuti pelatihan keterampilan berikut sampai selesai dan dinyatakan LULUS:');
    doc.moveDown(0.6);
    baris('Kelas pelatihan', d.kelas.nama, true);
    baris('Jenis keterampilan', d.kelas.jenis);
    baris('Waktu pelatihan', `${formatTanggalPanjang(d.kelas.mulai)} s.d. ${formatTanggalPanjang(d.kelas.selesai)}`);
    baris('Jumlah sesi', `${d.jpSesi.length} sesi`);
    baris('Total jam pelatihan', `${d.totalJp} JP (${d.jpSesi.join(' + ')} JP)`, true);
    baris('Kehadiran', `${d.hadir} dari ${d.jpSesi.length} sesi`);
    baris('Nilai uji praktik', angkaId(d.nilai));
    doc.moveDown(0.6);
    paragraf('Syarat lulus: hadir paling sedikit 8 dari 10 sesi dan nilai uji praktik paling rendah 75,00. '
      + `Hasil ini disahkan Pengurus inti pada ${formatTanggalPanjang(d.disahkan.pada)}.`);
    doc.moveDown(0.6);
    paragraf('Surat keterangan ini dibuat untuk dipergunakan sebagaimana mestinya.');

    // ---- Tanda tangan ----
    doc.moveDown(2);
    const xTtd = kiri + lebar - 220;
    const yTtd = doc.y;
    doc.font('Helvetica').fontSize(11).fillColor(WARNA_TEKS)
      .text(`${d.desa}, ${formatTanggalPanjang(d.tanggalTerbit)}`, xTtd, yTtd, { width: 220 })
      .text(`Pengurus inti ${pny.nama}`, xTtd, doc.y, { width: 220 });
    doc.moveDown(3.5);
    doc.font('Helvetica-Bold').text(d.disahkan.oleh, xTtd, doc.y, { width: 220, underline: true });
    doc.x = kiri;

    // ---- Penafian wajib (REQ-D06 kriteria 3), di kotak bawah halaman ----
    const yKotak = doc.page.height - doc.page.margins.bottom - 64;
    doc.roundedRect(kiri, yKotak, lebar, 52, 6).lineWidth(1).strokeColor('#CAC4CF').stroke();
    doc.font('Helvetica-Bold').fontSize(10).fillColor(WARNA_TEKS)
      .text(PENAFIAN, kiri + 12, yKotak + 10, { width: lebar - 24 });
    doc.font('Helvetica').fontSize(9).fillColor(WARNA_SEKUNDER)
      .text(`${NAMA_DOKUMEN} diterbitkan oleh aplikasi DayaMuda. Keaslian nomor registrasi dapat ditanyakan ke Pengurus inti Karang Taruna.`,
        kiri + 12, doc.y + 2, { width: lebar - 24 });

    doc.end();
  });
}

module.exports = { buatPdfSurat, namaBerkas, NAMA_DOKUMEN, PENAFIAN };
