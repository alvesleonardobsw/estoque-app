// Gravador minimo de arquivos .xlsx (celulas, estilos, formulas e graficos de coluna).
// Um .xlsx e um zip de XMLs; as bibliotecas prontas ou nao geram graficos ou trazem dezenas
// de dependencias. Nao sabe nada do negocio: a planilha do Financeiro esta em planilha.ts.

import { strToU8, zipSync } from "fflate";

export type Borda = "thick" | "double";

export type Estilo = {
  fonte?: string;
  tamanho?: number;
  negrito?: boolean;
  italico?: boolean;
  cor?: string;
  fundo?: string;
  formato?: string;
  alinhamento?: "center";
  borda?: { esquerda?: Borda; direita?: Borda; cima?: Borda; baixo?: Borda };
};

// Formula sempre com o valor ja calculado, para aparecer tambem na previa do celular.
export type Valor = string | number | { formula: string; valor: number };

// Celula com lista para escolher (a setinha do Excel); as opcoes vem de um intervalo da aba.
export type Lista = { celula: string; opcoes: string };

export type Grafico = {
  titulo: string;
  categorias: { ref: string; valores: string[] };
  valores: { ref: string; valores: number[]; formato: string };
  // Posicao em colunas/linhas a partir de zero.
  de: [number, number];
  ate: [number, number];
};

export type Aba = {
  nome: string;
  celulas: Map<string, { valor?: Valor; estilo?: Estilo }>;
  mesclas: string[];
  larguras: Record<string, number>;
  alturas: Record<number, number>;
  graficos: Grafico[];
  listas: Lista[];
  congelarLinhas?: number;
};

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const NS_REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const NS_PACOTE = "http://schemas.openxmlformats.org/package/2006/relationships";
const NS_DESENHO = "http://schemas.openxmlformats.org/drawingml/2006/main";
const NS_GRAFICO = "http://schemas.openxmlformats.org/drawingml/2006/chart";
const COR_GRAFICO = "4285F4";

export function novaAba(nome: string): Aba {
  return { nome, celulas: new Map(), mesclas: [], larguras: {}, alturas: {}, graficos: [], listas: [] };
}

export function escaparXml(texto: string) {
  return (
    texto
      // Caracteres de controle nao podem existir em XML: o Excel diria que o arquivo esta corrompido.
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
  );
}

export function letraColuna(numero: number): string {
  const resto = (numero - 1) % 26;
  return (numero > 26 ? letraColuna((numero - 1 - resto) / 26) : "") + String.fromCharCode(65 + resto);
}

export function numeroColuna(letras: string) {
  return [...letras].reduce((total, letra) => total * 26 + letra.charCodeAt(0) - 64, 0);
}

// "aaaa-mm-dd" -> numero de serie de data do Excel.
export function dataExcel(data: string) {
  return Date.parse(`${data}T00:00:00Z`) / 86_400_000 + 25_569;
}

function criarEstilos() {
  const fontes = ['<font><sz val="10"/><name val="Arial"/></font>'];
  const fundos = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'];
  const bordas = ["<border><left/><right/><top/><bottom/><diagonal/></border>"];
  const formatos: string[] = [];
  const combinacoes = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'];

  function indice(lista: string[], xml: string) {
    const existente = lista.indexOf(xml);
    return existente >= 0 ? existente : lista.push(xml) - 1;
  }

  function lado(nome: string, borda?: Borda) {
    return borda ? `<${nome} style="${borda}"><color rgb="FF000000"/></${nome}>` : `<${nome}/>`;
  }

  return {
    registrar(estilo: Estilo | undefined) {
      if (!estilo) return 0;
      const fonte = indice(
        fontes,
        `<font>${estilo.negrito ? "<b/>" : ""}${estilo.italico ? "<i/>" : ""}<sz val="${estilo.tamanho ?? 10}"/><color rgb="FF${estilo.cor ?? "000000"}"/><name val="${escaparXml(estilo.fonte ?? "Arial")}"/></font>`,
      );
      const fundo = estilo.fundo
        ? indice(
            fundos,
            `<fill><patternFill patternType="solid"><fgColor rgb="FF${estilo.fundo}"/><bgColor indexed="64"/></patternFill></fill>`,
          )
        : 0;
      const { esquerda, direita, cima, baixo } = estilo.borda ?? {};
      const borda = indice(
        bordas,
        `<border>${lado("left", esquerda)}${lado("right", direita)}${lado("top", cima)}${lado("bottom", baixo)}<diagonal/></border>`,
      );
      const formato = estilo.formato ? 164 + indice(formatos, escaparXml(estilo.formato)) : 0;
      return indice(
        combinacoes,
        `<xf numFmtId="${formato}" fontId="${fonte}" fillId="${fundo}" borderId="${borda}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment${estilo.alinhamento ? ` horizontal="${estilo.alinhamento}"` : ""} vertical="center"/></xf>`,
      );
    },
    xml() {
      const lista = (tag: string, itens: string[]) => `<${tag} count="${itens.length}">${itens.join("")}</${tag}>`;
      return `${XML}<styleSheet xmlns="${NS}">${
        formatos.length
          ? lista("numFmts", formatos.map((codigo, i) => `<numFmt numFmtId="${164 + i}" formatCode="${codigo}"/>`))
          : ""
      }${lista("fonts", fontes)}${lista("fills", fundos)}${lista("borders", bordas)}<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>${lista("cellXfs", combinacoes)}<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
    },
  };
}

function xmlCelula(ref: string, valor: Valor | undefined, estilo: number) {
  const inicio = `<c r="${ref}" s="${estilo}"`;
  if (valor === undefined) return `${inicio}/>`;
  if (typeof valor === "number") return `${inicio}><v>${valor}</v></c>`;
  // Texto vai sempre como texto: um nome comecando com "=" nunca vira formula.
  if (typeof valor === "string") {
    return `${inicio} t="inlineStr"><is><t xml:space="preserve">${escaparXml(valor)}</t></is></c>`;
  }
  return `${inicio}><f>${escaparXml(valor.formula)}</f><v>${valor.valor}</v></c>`;
}

function xmlAba(aba: Aba, registrar: (estilo: Estilo | undefined) => number) {
  const linhas = new Map<number, { coluna: number; xml: string }[]>();
  for (const [ref, celula] of aba.celulas) {
    const [, letras, numero] = ref.match(/^([A-Z]+)(\d+)$/)!;
    const linha = linhas.get(Number(numero)) ?? [];
    linha.push({ coluna: numeroColuna(letras), xml: xmlCelula(ref, celula.valor, registrar(celula.estilo)) });
    linhas.set(Number(numero), linha);
  }

  const dados = [...linhas]
    .sort(([a], [b]) => a - b)
    .map(([numero, celulas]) => {
      const altura = aba.alturas[numero];
      return `<row r="${numero}"${altura ? ` ht="${altura}" customHeight="1"` : ""}>${celulas
        .sort((a, b) => a.coluna - b.coluna)
        .map((celula) => celula.xml)
        .join("")}</row>`;
    })
    .join("");

  const colunas = Object.entries(aba.larguras)
    .map(([letras, largura]) => ({ n: numeroColuna(letras), largura }))
    .sort((a, b) => a.n - b.n)
    .map(({ n, largura }) => `<col min="${n}" max="${n}" width="${largura}" customWidth="1"/>`)
    .join("");

  const painel = aba.congelarLinhas
    ? `<pane ySplit="${aba.congelarLinhas}" topLeftCell="A${aba.congelarLinhas + 1}" activePane="bottomLeft" state="frozen"/>`
    : "";

  return `${XML}<worksheet xmlns="${NS}" xmlns:r="${NS_REL}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView showGridLines="0" workbookViewId="0">${painel}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="15.75" customHeight="1"/>${
    colunas ? `<cols>${colunas}</cols>` : ""
  }<sheetData>${dados}</sheetData>${
    aba.mesclas.length
      ? `<mergeCells count="${aba.mesclas.length}">${aba.mesclas.map((ref) => `<mergeCell ref="${ref}"/>`).join("")}</mergeCells>`
      : ""
  }${
    aba.listas.length
      ? `<dataValidations count="${aba.listas.length}">${aba.listas
          .map(
            ({ celula, opcoes }) =>
              `<dataValidation type="list" allowBlank="1" showErrorMessage="1" errorTitle="Opção inválida" error="Escolha uma das opções da lista." sqref="${celula}"><formula1>${escaparXml(opcoes)}</formula1></dataValidation>`,
          )
          .join("")}</dataValidations>`
      : ""
  }<pageMargins left="0.3" right="0.3" top="0.3" bottom="0.3" header="0.2" footer="0.2"/><pageSetup paperSize="9" orientation="landscape" fitToHeight="0"/>${
    aba.graficos.length ? '<drawing r:id="rId1"/>' : ""
  }</worksheet>`;
}

function xmlGrafico(grafico: Grafico) {
  const cacheTexto = grafico.categorias.valores
    .map((texto, i) => `<c:pt idx="${i}"><c:v>${escaparXml(texto)}</c:v></c:pt>`)
    .join("");
  const cacheNumero = grafico.valores.valores.map((n, i) => `<c:pt idx="${i}"><c:v>${n}</c:v></c:pt>`).join("");
  const formato = escaparXml(grafico.valores.formato);
  const serie = `<c:ser><c:idx val="0"/><c:order val="0"/><c:spPr><a:solidFill><a:srgbClr val="${COR_GRAFICO}"/></a:solidFill></c:spPr><c:invertIfNegative val="0"/><c:dLbls><c:numFmt formatCode="${formato}" sourceLinked="0"/><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr><c:showLegendKey val="0"/><c:showVal val="1"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/></c:dLbls><c:cat><c:strRef><c:f>${escaparXml(grafico.categorias.ref)}</c:f><c:strCache><c:ptCount val="${grafico.categorias.valores.length}"/>${cacheTexto}</c:strCache></c:strRef></c:cat><c:val><c:numRef><c:f>${escaparXml(grafico.valores.ref)}</c:f><c:numCache><c:formatCode>${formato}</c:formatCode><c:ptCount val="${grafico.valores.valores.length}"/>${cacheNumero}</c:numCache></c:numRef></c:val></c:ser>`;

  const desenho = `<c:barChart><c:barDir val="col"/><c:grouping val="clustered"/><c:varyColors val="0"/>${serie}<c:gapWidth val="60"/><c:axId val="111"/><c:axId val="112"/></c:barChart><c:catAx><c:axId val="111"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="b"/><c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="low"/><c:crossAx val="112"/><c:crosses val="autoZero"/></c:catAx><c:valAx><c:axId val="112"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="l"/><c:majorGridlines><c:spPr><a:ln w="6350"><a:solidFill><a:srgbClr val="D9D9D9"/></a:solidFill></a:ln></c:spPr></c:majorGridlines><c:numFmt formatCode="${formato}" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:crossAx val="111"/><c:crosses val="autoZero"/></c:valAx>`;

  return `${XML}<c:chartSpace xmlns:c="${NS_GRAFICO}" xmlns:a="${NS_DESENHO}" xmlns:r="${NS_REL}"><c:roundedCorners val="0"/><c:chart><c:title><c:tx><c:rich><a:bodyPr/><a:p><a:pPr><a:defRPr sz="1400" b="1"/></a:pPr><a:r><a:rPr lang="pt-BR" sz="1400" b="1"/><a:t>${escaparXml(grafico.titulo)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title><c:autoTitleDeleted val="0"/><c:plotArea><c:layout/>${desenho}</c:plotArea><c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart></c:chartSpace>`;
}

function xmlDesenho(graficos: Grafico[]) {
  const ponto = (tag: string, [coluna, linha]: [number, number]) =>
    `<xdr:${tag}><xdr:col>${coluna}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${linha}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:${tag}>`;
  const quadros = graficos
    .map(
      (grafico, i) =>
        `<xdr:twoCellAnchor>${ponto("from", grafico.de)}${ponto("to", grafico.ate)}<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${i + 2}" name="Grafico ${i + 1}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="${NS_GRAFICO}"><c:chart xmlns:c="${NS_GRAFICO}" r:id="rId${i + 1}"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor>`,
    )
    .join("");
  return `${XML}<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="${NS_DESENHO}" xmlns:r="${NS_REL}">${quadros}</xdr:wsDr>`;
}

function xmlRelacoes(relacoes: { tipo: string; alvo: string }[]) {
  return `${XML}<Relationships xmlns="${NS_PACOTE}">${relacoes
    .map(({ tipo, alvo }, i) => `<Relationship Id="rId${i + 1}" Type="${NS_REL}/${tipo}" Target="${alvo}"/>`)
    .join("")}</Relationships>`;
}

export function gerarXlsx(abas: Aba[], abaAtiva = 0): Uint8Array<ArrayBuffer> {
  const estilos = criarEstilos();
  const arquivos: Record<string, string> = {};
  const tipos: string[] = [];
  const tipo = (caminho: string, conteudo: string) =>
    tipos.push(`<Override PartName="/${caminho}" ContentType="application/vnd.openxmlformats-officedocument.${conteudo}+xml"/>`);
  let totalDesenhos = 0;
  let totalGraficos = 0;

  abas.forEach((aba, i) => {
    const caminho = `xl/worksheets/sheet${i + 1}.xml`;
    arquivos[caminho] = xmlAba(aba, estilos.registrar);
    tipo(caminho, "spreadsheetml.worksheet");
    if (aba.graficos.length === 0) return;

    const desenho = ++totalDesenhos;
    arquivos[`xl/worksheets/_rels/sheet${i + 1}.xml.rels`] = xmlRelacoes([
      { tipo: "drawing", alvo: `../drawings/drawing${desenho}.xml` },
    ]);
    arquivos[`xl/drawings/drawing${desenho}.xml`] = xmlDesenho(aba.graficos);
    tipo(`xl/drawings/drawing${desenho}.xml`, "drawing");
    arquivos[`xl/drawings/_rels/drawing${desenho}.xml.rels`] = xmlRelacoes(
      aba.graficos.map((grafico) => {
        const numero = ++totalGraficos;
        arquivos[`xl/charts/chart${numero}.xml`] = xmlGrafico(grafico);
        tipo(`xl/charts/chart${numero}.xml`, "drawingml.chart");
        return { tipo: "chart", alvo: `../charts/chart${numero}.xml` };
      }),
    );
  });

  arquivos["xl/styles.xml"] = estilos.xml();
  tipo("xl/styles.xml", "spreadsheetml.styles");
  arquivos["xl/workbook.xml"] =
    `${XML}<workbook xmlns="${NS}" xmlns:r="${NS_REL}"><bookViews><workbookView activeTab="${abaAtiva}"/></bookViews><sheets>${abas
      .map((aba, i) => `<sheet name="${escaparXml(aba.nome)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
      .join("")}</sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`;
  tipo("xl/workbook.xml", "spreadsheetml.sheet.main");
  arquivos["xl/_rels/workbook.xml.rels"] = xmlRelacoes([
    ...abas.map((_, i) => ({ tipo: "worksheet", alvo: `worksheets/sheet${i + 1}.xml` })),
    { tipo: "styles", alvo: "styles.xml" },
  ]);
  arquivos["_rels/.rels"] = xmlRelacoes([{ tipo: "officeDocument", alvo: "xl/workbook.xml" }]);
  arquivos["[Content_Types].xml"] =
    `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${tipos.join("")}</Types>`;

  return zipSync(Object.fromEntries(Object.entries(arquivos).map(([nome, xml]) => [nome, strToU8(xml)])));
}
