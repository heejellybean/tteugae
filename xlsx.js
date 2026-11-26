// 도안 xlsx 생성기 (외부 라이브러리 없이 OOXML + 무압축 ZIP)
// 방안뜨기: 칸 값 A/B, 대바늘: 칸 값 A, B, C… + 칸 색, 기호가 있으면 '기호 도안' 시트 추가
(function (root) {
  const enc = new TextEncoder();
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const colName = n => { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
  const LET = i => i < 26 ? String.fromCharCode(65 + i) : colName(i + 1);
  const argb = h => 'FF' + h.replace('#', '').toUpperCase().padStart(6, '0').slice(-6);
  const lum = h => { const n = parseInt(h.replace('#', ''), 16); return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255); };

  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = b => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  function zip(files) {
    const parts = [], central = []; let off = 0;
    for (const [name, text] of files) {
      const nb = enc.encode(name), data = enc.encode(text), crc = crc32(data);
      const h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
      h.setUint16(10, 0, true); h.setUint16(12, 0x21, true); h.setUint32(14, crc, true);
      h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, nb.length, true); h.setUint16(28, 0, true);
      parts.push(new Uint8Array(h.buffer), nb, data);
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true);
      c.setUint16(12, 0, true); c.setUint16(14, 0x21, true); c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true);
      c.setUint16(28, nb.length, true); c.setUint32(42, off, true);
      central.push(new Uint8Array(c.buffer), nb);
      off += 30 + nb.length + data.length;
    }
    const cdSize = central.reduce((s, a) => s + a.length, 0), e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, cdSize, true); e.setUint32(16, off, true);
    const all = [...parts, ...central, new Uint8Array(e.buffer)], out = new Uint8Array(all.reduce((s, a) => s + a.length, 0));
    let p = 0; for (const a of all) { out.set(a, p); p += a.length; }
    return out;
  }

  // grid: 0행 = 맨 위(가장 높은 단). 방안뜨기 1 = B, 대바늘은 팔레트 번호
  function buildXlsx({ grid, cols, rows, info, kind = 'filet', palette, sym, symNames }) {
    const knit = kind === 'knit';
    const colors = knit ? palette.map(p => p.hex) : ['#ffffff', '#222222'];
    const nc = colors.length;
    // 글꼴: 0 기본, 1 번호(작은 회색), 2 굵게, 3 기호 검정, 4 기호 흰색, 5.. 색마다 숨김 글자
    const fonts = ['<font><sz val="11"/><color rgb="FF000000"/><name val="Calibri"/><family val="2"/></font>',
      '<font><sz val="7"/><color rgb="FF555555"/><name val="Calibri"/><family val="2"/></font>',
      '<font><b/><sz val="11"/><color rgb="FF000000"/><name val="Calibri"/><family val="2"/></font>',
      '<font><sz val="7"/><color rgb="FF1D2125"/><name val="Calibri"/><family val="2"/></font>',
      '<font><sz val="7"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font>',
      ...colors.map(c => `<font><sz val="9"/><color rgb="${argb(c)}"/><name val="Calibri"/><family val="2"/></font>`)];
    // 채우기: 0 없음, 1 gray125, 2 머리 회색, 3.. 색마다
    const fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>',
      '<fill><patternFill patternType="solid"><fgColor rgb="FFF2F2F2"/><bgColor indexed="64"/></patternFill></fill>',
      ...colors.map(c => `<fill><patternFill patternType="solid"><fgColor rgb="${argb(c)}"/><bgColor indexed="64"/></patternFill></fill>`)];
    const line = knit ? 'FFBFBFBF' : 'FFC8C8C8', thick = 'FF9AA0A6';
    // 테두리: 0 없음, 1~4 (위 굵게 여부 × 오른쪽 굵게 여부)
    const borders = ['<border><left/><right/><top/><bottom/><diagonal/></border>',
      ...[[0, 0], [0, 1], [1, 0], [1, 1]].map(([t, r]) => `<border><left style="thin"><color rgb="${line}"/></left><right style="${r ? 'medium' : 'thin'}"><color rgb="${r ? thick : line}"/></right><top style="${t ? 'medium' : 'thin'}"><color rgb="${t ? thick : line}"/></top><bottom style="thin"><color rgb="${line}"/></bottom><diagonal/></border>`)];
    const xfs = [], X = s => { xfs.push(s); return xfs.length - 1; };
    const center = '<alignment horizontal="center" vertical="center"/>';
    const sDefault = X('<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>');
    const sHead = X(`<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">${center}</xf>`);
    const sRowNum = [X(`<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">${center}</xf>`),
      X(`<xf numFmtId="0" fontId="1" fillId="2" borderId="3" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">${center}</xf>`)];
    const sData = colors.map((c, i) => [1, 2, 3, 4].map(b => X(`<xf numFmtId="0" fontId="${5 + i}" fillId="${3 + i}" borderId="${b}" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">${center}</xf>`)));
    const sSym = colors.map((c, i) => [1, 2, 3, 4].map(b => X(`<xf numFmtId="0" fontId="${lum(c) < 110 ? 4 : 3}" fillId="${3 + i}" borderId="${b}" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" shrinkToFit="1"/></xf>`)));
    const sKey = X('<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>');
    const sWrap = X('<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf>');
    const sSwatch = colors.map((c, i) => X(`<xf numFmtId="0" fontId="0" fillId="${3 + i}" borderId="1" xfId="0" applyFill="1" applyBorder="1"/>`));
    const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="${fonts.length}">${fonts.join('')}</fonts>
<fills count="${fills.length}">${fills.join('')}</fills>
<borders count="${borders.length}">${borders.join('')}</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="${xfs.length}">${xfs.join('')}</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
<dxfs count="${nc}">${colors.map(c => `<dxf><font><color rgb="${argb(c)}"/></font><fill><patternFill patternType="solid"><fgColor rgb="${argb(c)}"/><bgColor rgb="${argb(c)}"/></patternFill></fill></dxf>`).join('')}</dxfs>
</styleSheet>`;

    const last = colName(cols + 1);
    const gridSheet = (valueOf, styleOf, cf) => {
      const sd = [];
      let r1 = `<row r="1" ht="15" customHeight="1"><c r="A1" t="inlineStr" s="${sHead}"><is><t>단</t></is></c>`;
      for (let c = 1; c <= cols; c++) r1 += `<c r="${colName(c + 1)}1" s="${sHead}"><v>${c}</v></c>`;
      sd.push(r1 + '</row>');
      for (let i = 0; i < rows; i++) {
        const er = i + 2, dan = rows - i, top = dan % 5 === 0 ? 1 : 0;
        let row = `<row r="${er}" ht="15" customHeight="1"><c r="A${er}" s="${sRowNum[top]}"><v>${dan}</v></c>`;
        for (let c = 1; c <= cols; c++) {
          const k = i * cols + c - 1, right = c % 5 === 0 && c !== cols ? 1 : 0, v = valueOf(k);
          const s = styleOf(k)[top * 2 + right];
          row += v === '' ? `<c r="${colName(c + 1)}${er}" s="${s}"/>` : `<c r="${colName(c + 1)}${er}" t="inlineStr" s="${s}"><is><t>${esc(v)}</t></is></c>`;
        }
        sd.push(row + '</row>');
      }
      return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<dimension ref="A1:${last}${rows + 1}"/>
<sheetViews><sheetView ${cf ? 'tabSelected="1" ' : ''}workbookViewId="0"><pane xSplit="1" ySplit="1" topLeftCell="B2" activePane="bottomRight" state="frozen"/><selection pane="topRight"/><selection pane="bottomLeft"/><selection pane="bottomRight" activeCell="B2" sqref="B2"/></sheetView></sheetViews>
<sheetFormatPr defaultRowHeight="15" customHeight="1"/>
<cols><col min="1" max="1" width="4.5" customWidth="1"/><col min="2" max="${cols + 1}" width="2.2" customWidth="1"/></cols>
<sheetData>${sd.join('')}</sheetData>
${cf ? `<conditionalFormatting sqref="B2:${last}${rows + 1}">${colors.map((c, i) => `<cfRule type="cellIs" dxfId="${i}" priority="${i + 1}" operator="equal"><formula>"${LET(i)}"</formula></cfRule>`).join('')}</conditionalFormatting>` : ''}
<pageMargins left="0.3" right="0.3" top="0.3" bottom="0.3" header="0.2" footer="0.2"/>
</worksheet>`;
    };
    const val = k => LET(Math.min(grid[k], nc - 1));
    const sheets = [[knit ? '대바늘 도안' : '방안뜨기 도안', gridSheet(val, k => sData[Math.min(grid[k], nc - 1)], true)]];
    const hasSym = knit && sym && sym.some(v => v > 0);
    if (hasSym) sheets.push(['기호 도안', gridSheet(k => sym[k] === 255 ? '〃' : sym[k] ? (symNames[sym[k]] || '') : '', k => sSym[Math.min(grid[k], nc - 1)], false)]);

    // 도안 정보 + 색, 기호 범례
    const infoRows = [];
    let r = 1;
    const kv = (k, v, swatch) => {
      const vcell = typeof v === 'number' ? `<c r="B${r}"><v>${v}</v></c>` : `<c r="B${r}" t="inlineStr" s="${sWrap}"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
      infoRows.push(`<row r="${r}"><c r="A${r}" t="inlineStr" s="${sKey}"><is><t>${esc(k)}</t></is></c>${vcell}${swatch != null ? `<c r="C${r}" s="${sSwatch[swatch]}"/>` : ''}</row>`); r++;
    };
    info.forEach(([k, v]) => kv(k, v));
    if (knit) {
      r++; kv('색 범례', '칸 값 = 색 글자');
      const cc = new Array(palette.length).fill(0); for (const v of grid) if (v < cc.length) cc[v]++;
      palette.forEach((p, i) => kv(LET(i), (p.name ? p.name + ' ' : '') + p.hex.toUpperCase() + ', ' + cc[i] + '코', i));
      if (hasSym) {
        r++; kv('기호 범례', "'기호 도안' 시트에 칸마다 기호 이름이 들어 있습니다");
        const sc = new Map(); for (const v of sym) if (v > 0 && v < 255) sc.set(v, (sc.get(v) || 0) + 1);
        [...sc.keys()].sort((a, b) => a - b).forEach(v => { const multi = /교차/.test(symNames[v]); kv(symNames[v], (multi ? sc.get(v) + '곳, 첫 칸에 이름, 이어지는 칸은 〃' : sc.get(v) + '코')); });
      }
    }
    const infoSheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"/></sheetViews><sheetFormatPr defaultRowHeight="15"/>
<cols><col min="1" max="1" width="22" customWidth="1"/><col min="2" max="2" width="60" customWidth="1"/><col min="3" max="3" width="6" customWidth="1"/></cols>
<sheetData>${infoRows.join('')}</sheetData><pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/></worksheet>`;
    sheets.push(['도안 정보', infoSheet]);

    const files = [
      ['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
      ['_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
      ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView activeTab="0"/></bookViews><sheets>${sheets.map(([n], i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
      ['xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
      ['xl/styles.xml', styles],
      ...sheets.map(([, x], i) => [`xl/worksheets/sheet${i + 1}.xml`, x]),
    ];
    return zip(files);
  }

  root.FiletXlsx = { buildXlsx, colName, LET };
})(typeof module !== 'undefined' && module.exports ? module.exports : window);
