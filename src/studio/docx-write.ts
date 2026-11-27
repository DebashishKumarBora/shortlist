// A small Word (.docx) writer for CVs and letters: one column, real Word bullets, standard styles, no tables,
// no text boxes, and contact details in the body (never in a header, where many parsers do not look).
import { strToU8, zipSync } from 'fflate';
import type { Doc } from './render.ts';

export interface DocxOptions {
  page?: 'A4' | 'Letter';
  font?: string;
  letter?: boolean;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');

function run(text: string, opts: { bold?: boolean; size?: number; color?: string; style?: string } = {}): string {
  const rpr = [
    opts.style ? '<w:rStyle w:val="' + opts.style + '"/>' : '',
    opts.bold ? '<w:b/>' : '',
    opts.color ? '<w:color w:val="' + opts.color + '"/>' : '',
    opts.size ? '<w:sz w:val="' + Math.round(opts.size * 2) + '"/><w:szCs w:val="' + Math.round(opts.size * 2) + '"/>' : '',
  ].join('');
  return '<w:r>' + (rpr ? '<w:rPr>' + rpr + '</w:rPr>' : '') + '<w:t xml:space="preserve">' + esc(text) + '</w:t></w:r>';
}

function para(style: string, inner: string, extra = ''): string {
  return '<w:p><w:pPr><w:pStyle w:val="' + style + '"/>' + extra + '</w:pPr>' + inner + '</w:p>';
}

export function writeDocx(doc: Doc, o: DocxOptions = {}): Uint8Array {
  const font = o.font || 'Calibri';
  const letter = !!o.letter;
  const rels: string[] = [];
  let rid = 10;
  const link = (url: string, text: string) => {
    const id = 'rId' + rid++;
    rels.push('<Relationship Id="' + id + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="' + esc(url) + '" TargetMode="External"/>');
    return '<w:hyperlink r:id="' + id + '">' + run(text, { style: 'Hyperlink' }) + '</w:hyperlink>';
  };
  const body: string[] = [];
  for (const b of doc.blocks) {
    if (b.kind === 'name') body.push(para('Name', run(b.text, { bold: true, size: letter ? 15 : 20 })));
    else if (b.kind === 'contact') {
      const inner = (b.parts || [{ text: b.text }]).map((p, i) => (i ? run('  |  ') : '') + (p.url ? link(p.url, p.text) : run(p.text))).join('');
      body.push(para('Contact', inner));
    } else if (b.kind === 'headline') body.push(para('Headline', run(b.text, { bold: true })));
    else if (b.kind === 'heading') body.push(para('Heading1', run(b.text.toUpperCase())));
    else if (b.kind === 'role') body.push(para('RoleTitle', run(b.text, { bold: true })));
    else if (b.kind === 'meta') body.push(para('RoleMeta', run(b.text)));
    else if (b.kind === 'bullet') body.push(para('ListBullet', run(b.text), '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>'));
    else body.push(para(letter ? 'LetterBody' : 'BodyText', run(b.text)));
  }
  const [pw, ph] = o.page === 'Letter' ? [12240, 15840] : [11906, 16838];
  const documentXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    '<w:body>' + body.join('') +
    '<w:sectPr><w:pgSz w:w="' + pw + '" w:h="' + ph + '"/><w:pgMar w:top="1000" w:right="1080" w:bottom="1000" w:left="1080" w:header="500" w:footer="500" w:gutter="0"/><w:cols w:space="708"/></w:sectPr>' +
    '</w:body></w:document>';
  const st = (id: string, name: string, ppr: string, rpr: string, extra = '') =>
    '<w:style w:type="paragraph" w:customStyle="1" w:styleId="' + id + '"><w:name w:val="' + name + '"/><w:basedOn w:val="Normal"/>' + extra + '<w:qFormat/><w:pPr>' + ppr + '</w:pPr><w:rPr>' + rpr + '</w:rPr></w:style>';
  const stylesXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="' + font + '" w:hAnsi="' + font + '" w:eastAsia="' + font + '" w:cs="' + font + '"/><w:sz w:val="21"/><w:szCs w:val="21"/><w:lang w:val="en-IN"/></w:rPr></w:rPrDefault>' +
    '<w:pPrDefault><w:pPr><w:spacing w:after="40" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
    '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>' +
    st('Name', 'Name', '<w:spacing w:after="40"/>', '<w:b/><w:sz w:val="' + (letter ? 30 : 40) + '"/><w:szCs w:val="' + (letter ? 30 : 40) + '"/>') +
    st('Contact', 'Contact', '<w:spacing w:after="' + (letter ? 280 : 60) + '"/>', '<w:color w:val="404040"/><w:sz w:val="19"/><w:szCs w:val="19"/>') +
    st('Headline', 'Headline', '<w:spacing w:after="40"/>', '<w:b/><w:color w:val="262626"/><w:sz w:val="22"/><w:szCs w:val="22"/>') +
    '<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:uiPriority w:val="9"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="220" w:after="80"/><w:pBdr><w:bottom w:val="single" w:sz="4" w:space="1" w:color="8C8C8C"/></w:pBdr><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="21"/><w:szCs w:val="21"/></w:rPr></w:style>' +
    st('RoleTitle', 'Role Title', '<w:keepNext/><w:spacing w:before="120" w:after="0"/>', '<w:b/><w:sz w:val="21"/><w:szCs w:val="21"/>') +
    st('RoleMeta', 'Role Details', '<w:keepNext/><w:spacing w:after="40"/>', '<w:color w:val="4D4D4D"/><w:sz w:val="19"/><w:szCs w:val="19"/>') +
    st('ListBullet', 'List Bullet', '<w:spacing w:after="30"/><w:ind w:left="300" w:hanging="220"/>', '') +
    st('BodyText', 'Body Text', '<w:spacing w:after="60"/>', '') +
    st('LetterBody', 'Letter Body', '<w:spacing w:after="200" w:line="288" w:lineRule="auto"/>', '<w:sz w:val="22"/><w:szCs w:val="22"/>') +
    '<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:uiPriority w:val="99"/><w:rPr><w:color w:val="1F4E9A"/><w:u w:val="single"/></w:rPr></w:style>' +
    '</w:styles>';
  const numberingXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    '<w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="300" w:hanging="220"/></w:pPr><w:rPr><w:rFonts w:ascii="' + font + '" w:hAnsi="' + font + '"/></w:rPr></w:lvl></w:abstractNum>' +
    '<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>' +
    '</w:numbering>';
  const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const files: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
        '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
        '<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>' +
        '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
        '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>',
    ),
    '_rels/.rels': strToU8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' +
        '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>',
    ),
    'word/_rels/document.xml.rels': strToU8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>' +
        rels.join('') + '</Relationships>',
    ),
    'word/document.xml': strToU8(documentXml),
    'word/styles.xml': strToU8(stylesXml),
    'word/numbering.xml': strToU8(numberingXml),
    'docProps/core.xml': strToU8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
        '<dc:title>' + esc(doc.title) + '</dc:title><dc:creator>' + esc(doc.author) + '</dc:creator><cp:lastModifiedBy>' + esc(doc.author) + '</cp:lastModifiedBy>' +
        '<dcterms:created xsi:type="dcterms:W3CDTF">' + now + '</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">' + now + '</dcterms:modified></cp:coreProperties>',
    ),
    'docProps/app.xml': strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Shortlist CV studio</Application></Properties>'),
  };
  return zipSync(files, { level: 6 });
}
