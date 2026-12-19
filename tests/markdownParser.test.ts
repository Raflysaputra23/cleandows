import { describe, expect, it } from 'vitest';
import { uraiInlineMarkdown, uraiMarkdown } from '../shared/markdownParser';

describe('markdownParser', () => {
  it('mengurai heading, teks inline, baris baru paragraf, dan garis pemisah', () => {
    const md = [
      '# Ringkasan Pembersihan',
      '### Detail *Sampah* dan **Keamanan** serta ***Penting*** dan ~~Usang~~',
      'Gunakan fitur `Cleaner` sekarang.',
      'Baris kedua tetap di paragraf sama.',
      '',
      '---',
    ].join('\n');

    const blok = uraiMarkdown(md);
    expect(blok).toEqual([
      {
        jenis: 'heading',
        tingkat: 1,
        isi: [{ jenis: 'teks', nilai: 'Ringkasan Pembersihan' }],
      },
      {
        jenis: 'heading',
        tingkat: 3,
        isi: [
          { jenis: 'teks', nilai: 'Detail ' },
          { jenis: 'miring', anak: [{ jenis: 'teks', nilai: 'Sampah' }] },
          { jenis: 'teks', nilai: ' dan ' },
          { jenis: 'tebal', anak: [{ jenis: 'teks', nilai: 'Keamanan' }] },
          { jenis: 'teks', nilai: ' serta ' },
          { jenis: 'tebal-miring', anak: [{ jenis: 'teks', nilai: 'Penting' }] },
          { jenis: 'teks', nilai: ' dan ' },
          { jenis: 'coret', anak: [{ jenis: 'teks', nilai: 'Usang' }] },
        ],
      },
      {
        jenis: 'paragraf',
        baris: [
          [
            { jenis: 'teks', nilai: 'Gunakan fitur ' },
            { jenis: 'kode', nilai: 'Cleaner' },
            { jenis: 'teks', nilai: ' sekarang.' },
          ],
          [{ jenis: 'teks', nilai: 'Baris kedua tetap di paragraf sama.' }],
        ],
      },
      { jenis: 'garis' },
    ]);
  });

  it('menjaga path Windows, identifier snake_case, dan ekspresi matematika tetap utuh', () => {
    const tokensPath = uraiInlineMarkdown(
      'Lokasi: C:\\Users\\Rafly\\AppData\\Local\\Temp dan `D:\\Proyek\\my_file_name.pdf`',
    );
    expect(tokensPath).toEqual([
      { jenis: 'teks', nilai: 'Lokasi: C:\\Users\\Rafly\\AppData\\Local\\Temp dan ' },
      { jenis: 'kode', nilai: 'D:\\Proyek\\my_file_name.pdf' },
    ]);

    const tokensSnake = uraiInlineMarkdown(
      'Tool pindai_sampah_cleaner dan dev_npm_cache serta hasil 2 * 3 * 4 aman dan __utama__ _jelas_.',
    );
    expect(tokensSnake).toEqual([
      {
        jenis: 'teks',
        nilai: 'Tool pindai_sampah_cleaner dan dev_npm_cache serta hasil 2 * 3 * 4 aman dan ',
      },
      { jenis: 'tebal', anak: [{ jenis: 'teks', nilai: 'utama' }] },
      { jenis: 'teks', nilai: ' ' },
      { jenis: 'miring', anak: [{ jenis: 'teks', nilai: 'jelas' }] },
      { jenis: 'teks', nilai: '.' },
    ]);
  });

  it('mengurai blok kode berpagar beserta bahasa dan menangani pagar yang tidak ditutup dengan aman', () => {
    const md = [
      '```text',
      'D:\\',
      '├── 01_Kuliah',
      '└── 02_Arsip',
      '```',
      '',
      '```powershell',
      'Get-ChildItem C:\\Temp',
    ].join('\n');

    const blok = uraiMarkdown(md);
    expect(blok).toEqual([
      {
        jenis: 'kode',
        bahasa: 'text',
        isi: 'D:\\\n├── 01_Kuliah\n└── 02_Arsip',
      },
      {
        jenis: 'kode',
        bahasa: 'powershell',
        isi: 'Get-ChildItem C:\\Temp',
      },
    ]);
  });

  it('mengurai daftar bersarang, kutipan blok, dan tabel GFM beserta perataan kolom', () => {
    const md = [
      '- Kategori Aman:',
      '  1. User Temp',
      '  2. Thumbnail Cache',
      '- Cache Dev (Opsional)',
      '',
      '> Jangan hapus **folder AppData** secara manual.',
      '',
      '| Kategori | Ukuran | Catatan \\| Aman |',
      '| :--- | :---: | ---: |',
      '| `user-temp` | 120 MB | Aman |',
      '| `dev-npm` | 300 MB | Opsional |',
    ].join('\n');

    const blok = uraiMarkdown(md);
    expect(blok).toEqual([
      {
        jenis: 'daftar',
        berurut: false,
        item: [
          {
            isi: [{ jenis: 'teks', nilai: 'Kategori Aman:' }],
            anak: [
              {
                jenis: 'daftar',
                berurut: true,
                item: [
                  { isi: [{ jenis: 'teks', nilai: 'User Temp' }] },
                  { isi: [{ jenis: 'teks', nilai: 'Thumbnail Cache' }] },
                ],
              },
            ],
          },
          { isi: [{ jenis: 'teks', nilai: 'Cache Dev (Opsional)' }] },
        ],
      },
      {
        jenis: 'kutipan',
        isi: [
          {
            jenis: 'paragraf',
            baris: [
              [
                { jenis: 'teks', nilai: 'Jangan hapus ' },
                { jenis: 'tebal', anak: [{ jenis: 'teks', nilai: 'folder AppData' }] },
                { jenis: 'teks', nilai: ' secara manual.' },
              ],
            ],
          },
        ],
      },
      {
        jenis: 'tabel',
        header: [
          [{ jenis: 'teks', nilai: 'Kategori' }],
          [{ jenis: 'teks', nilai: 'Ukuran' }],
          [{ jenis: 'teks', nilai: 'Catatan | Aman' }],
        ],
        perataan: ['left', 'center', 'right'],
        baris: [
          [
            [{ jenis: 'kode', nilai: 'user-temp' }],
            [{ jenis: 'teks', nilai: '120 MB' }],
            [{ jenis: 'teks', nilai: 'Aman' }],
          ],
          [
            [{ jenis: 'kode', nilai: 'dev-npm' }],
            [{ jenis: 'teks', nilai: '300 MB' }],
            [{ jenis: 'teks', nilai: 'Opsional' }],
          ],
        ],
      },
    ]);
  });

  it('menjaga payload XSS tetap inert dan hanya mengizinkan tautan http atau https yang sah', () => {
    const tokens = uraiInlineMarkdown(
      '<script>alert(1)</script> <img src=x onerror=alert(1)> [klik](javascript:alert(1)) [Lokal](file:///C:/a) [Docs](https://example.com/panduan)',
    );

    expect(tokens).toEqual([
      {
        jenis: 'teks',
        nilai: '<script>alert(1)</script> <img src=x onerror=alert(1)> ',
      },
      { jenis: 'tautan', label: 'klik' },
      { jenis: 'teks', nilai: ' ' },
      { jenis: 'tautan', label: 'Lokal' },
      { jenis: 'teks', nilai: ' ' },
      { jenis: 'tautan', label: 'Docs', urlAman: 'https://example.com/panduan' },
    ]);
  });

  it('menangani multi sub-daftar, blok kode di dalam daftar, path Windows khusus, emphasis bersarang, tabel GFM fleksibel, dan input besar secara linear', () => {
    // 1. Multi sub-daftar + blok kode terindentasi (setelah sub-daftar & setelah baris kosong)
    const daftarMd = [
      '- Item Utama:',
      '  - Sub Bullet',
      '  1. Sub Nomor',
      '    ```powershell',
      '    Get-Volume',
      '    ```',
      '',
      '  ```text',
      '  D:\\Struktur',
      '  ```',
    ].join('\n');
    const blokDaftar = uraiMarkdown(daftarMd);
    expect(blokDaftar).toEqual([
      {
        jenis: 'daftar',
        berurut: false,
        item: [
          {
            isi: [{ jenis: 'teks', nilai: 'Item Utama:' }],
            anak: [
              {
                jenis: 'daftar',
                berurut: false,
                item: [{ isi: [{ jenis: 'teks', nilai: 'Sub Bullet' }] }],
              },
              {
                jenis: 'daftar',
                berurut: true,
                item: [
                  {
                    isi: [{ jenis: 'teks', nilai: 'Sub Nomor' }],
                    anak: [{ jenis: 'kode', bahasa: 'powershell', isi: 'Get-Volume' }],
                  },
                ],
              },
              { jenis: 'kode', bahasa: 'text', isi: 'D:\\Struktur' },
            ],
          },
        ],
      },
    ]);

    const daftarSetelahKosong = uraiMarkdown(
      '1. Jalankan:\n\n    ```powershell\n    Get-Volume\n    ```\n\n2. Selesai',
    );
    expect(daftarSetelahKosong).toEqual([
      {
        jenis: 'daftar',
        berurut: true,
        item: [
          {
            isi: [{ jenis: 'teks', nilai: 'Jalankan:' }],
            anak: [{ jenis: 'kode', bahasa: 'powershell', isi: 'Get-Volume' }],
          },
          { isi: [{ jenis: 'teks', nilai: 'Selesai' }] },
        ],
      },
    ]);

    // 2. Path Windows berawalan _, ~$, [, __pycache__, wildcard *.tmp, berspasi, dan **D:\**
    const pathKhusus =
      'C:\\Temp\\~$report.docx dan C:\\Users\\Rafly\\_project\\data serta D:\\[2025]\\_arsip\\~$file.docx dan C:\\Program Files (x86)\\_cache\\~$temp.docx dan C:\\Users\\Rafly\\My Folder\\__pycache__\\temp_file_';
    expect(uraiInlineMarkdown(pathKhusus)).toEqual([{ jenis: 'teks', nilai: pathKhusus }]);

    expect(uraiInlineMarkdown('**D:\\** dan *C:\\Temp\\*')).toEqual([
      { jenis: 'tebal', anak: [{ jenis: 'teks', nilai: 'D:\\' }] },
      { jenis: 'teks', nilai: ' dan ' },
      { jenis: 'miring', anak: [{ jenis: 'teks', nilai: 'C:\\Temp\\' }] },
    ]);

    expect(
      uraiInlineMarkdown(
        'File sementara C:\\Windows\\Temp\\*.tmp dan C:\\Users\\Rafly\\AppData\\Local\\Temp\\*.log aman.',
      ),
    ).toEqual([
      {
        jenis: 'teks',
        nilai:
          'File sementara C:\\Windows\\Temp\\*.tmp dan C:\\Users\\Rafly\\AppData\\Local\\Temp\\*.log aman.',
      },
    ]);

    // 3. Emphasis bersarang simetris, ** tak tertutup, ___tebal miring___, dan tautan bertitle
    expect(uraiInlineMarkdown('**Perhatian: *jangan hapus***')).toEqual([
      {
        jenis: 'tebal',
        anak: [
          { jenis: 'teks', nilai: 'Perhatian: ' },
          { jenis: 'miring', anak: [{ jenis: 'teks', nilai: 'jangan hapus' }] },
        ],
      },
    ]);
    expect(uraiInlineMarkdown('***Penting*: Jangan hapus folder AppData**')).toEqual([
      {
        jenis: 'tebal',
        anak: [
          { jenis: 'miring', anak: [{ jenis: 'teks', nilai: 'Penting' }] },
          { jenis: 'teks', nilai: ': Jangan hapus folder AppData' },
        ],
      },
    ]);
    expect(uraiInlineMarkdown('___miring_ dan tebal__')).toEqual([
      {
        jenis: 'tebal',
        anak: [
          { jenis: 'miring', anak: [{ jenis: 'teks', nilai: 'miring' }] },
          { jenis: 'teks', nilai: ' dan tebal' },
        ],
      },
    ]);
    expect(uraiInlineMarkdown('*miring **tebal***')).toEqual([
      {
        jenis: 'miring',
        anak: [
          { jenis: 'teks', nilai: 'miring ' },
          { jenis: 'tebal', anak: [{ jenis: 'teks', nilai: 'tebal' }] },
        ],
      },
    ]);
    expect(uraiInlineMarkdown('***tebal** dan miring*')).toEqual([
      {
        jenis: 'miring',
        anak: [
          { jenis: 'tebal', anak: [{ jenis: 'teks', nilai: 'tebal' }] },
          { jenis: 'teks', nilai: ' dan miring' },
        ],
      },
    ]);
    expect(uraiInlineMarkdown('**Catatan: gunakan *Cleaner*')).toEqual([
      { jenis: 'teks', nilai: '**Catatan: gunakan ' },
      { jenis: 'miring', anak: [{ jenis: 'teks', nilai: 'Cleaner' }] },
    ]);
    expect(uraiInlineMarkdown('___utama___ dan [Docs](https://example.com "Panduan")')).toEqual([
      { jenis: 'tebal-miring', anak: [{ jenis: 'teks', nilai: 'utama' }] },
      { jenis: 'teks', nilai: ' dan ' },
      { jenis: 'tautan', label: 'Docs', urlAman: 'https://example.com/' },
    ]);

    // 4. Tabel 2-strip, baris bernomor tanpa pipe awal, dan folder berakhiran \ di tabel kompak
    const tabelMd = [
      'Drive | Ukuran',
      '-- | :--:',
      '1. Temp | 50 MB',
      '| C:\\ | 500 GB |',
      '| C:\\Temp\\| Aman |',
      '| 500 MB | C:\\Temp\\|',
    ].join('\n');
    const blokTabel = uraiMarkdown(tabelMd);
    expect(blokTabel).toEqual([
      {
        jenis: 'tabel',
        header: [[{ jenis: 'teks', nilai: 'Drive' }], [{ jenis: 'teks', nilai: 'Ukuran' }]],
        perataan: ['left', 'center'],
        baris: [
          [[{ jenis: 'teks', nilai: '1. Temp' }], [{ jenis: 'teks', nilai: '50 MB' }]],
          [[{ jenis: 'teks', nilai: 'C:\\' }], [{ jenis: 'teks', nilai: '500 GB' }]],
          [[{ jenis: 'teks', nilai: 'C:\\Temp\\' }], [{ jenis: 'teks', nilai: 'Aman' }]],
          [[{ jenis: 'teks', nilai: '500 MB' }], [{ jenis: 'teks', nilai: 'C:\\Temp\\' }]],
        ],
      },
    ]);

    // 5. Kinerja linear O(n) untuk semua pola input besar & delimiter tak tertutup (anti-ReDoS)
    const mulaiMs = performance.now();
    uraiMarkdown(`| A | B |\n| ---${' '.repeat(20_000)}x`);
    uraiMarkdown(`# ${' '.repeat(30_000)}#${' '.repeat(30_000)}x`);
    uraiInlineMarkdown(`**${'`'.repeat(10_000)}`);
    uraiInlineMarkdown('_a '.repeat(20_000));
    uraiInlineMarkdown('*a '.repeat(5_000));
    uraiInlineMarkdown('~~a '.repeat(5_000));
    uraiInlineMarkdown('['.repeat(40_000) + ']');
    uraiInlineMarkdown('[]('.repeat(10_000) + ')'.repeat(10_000));
    uraiInlineMarkdown('\\*'.repeat(20_000));
    uraiInlineMarkdown('***a '.repeat(10_000));
    uraiInlineMarkdown('___a '.repeat(10_000));
    uraiInlineMarkdown('****a '.repeat(5_000));
    uraiInlineMarkdown('____a '.repeat(5_000));
    uraiInlineMarkdown('['.repeat(20_000) + '](');
    uraiInlineMarkdown('['.repeat(20_000) + '](' + 'a'.repeat(600) + ')');
    const durasiMs = performance.now() - mulaiMs;
    expect(durasiMs).toBeLessThan(250);
  });
});
