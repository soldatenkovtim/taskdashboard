type Table = (string | number | null | undefined)[][];
function download(content: Blob, name: string) {
  const url = URL.createObjectURL(content),
    a = document.createElement("a");
  a.href = url;
  a.download = "360." + name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
export function csv(table: Table) {
  const rows = table.map((row) =>
    row
      .map((cell) => {
        const value = String(cell ?? "");
        return (
          '"' +
          (/^\s*[=+@-]/.test(value) ? "'" : "") +
          value.replaceAll('"', '""') +
          '"'
        );
      })
      .join(";"),
  );
  download(
    new Blob(["\ufeff" + rows.join("\r\n")], {
      type: "text/csv;charset=utf-8",
    }),
    "csv",
  );
}
export async function xlsx(table: Table) {
  const Zip = (await import("jszip")).default;
  const zip = new Zip();
  const ns = "http://schemas.openxmlformats.org/",
    sheet = ns + "spreadsheetml/2006/main",
    rel = ns + "officeDocument/2006/relationships";
  const links = (type: string, target: string) =>
    `<Relationships xmlns="${ns}package/2006/relationships"><Relationship Id="rId1" Type="${rel}/${type}" Target="${target}"/></Relationships>`;
  zip.file(
    "[Content_Types].xml",
    `<Types xmlns="${ns}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`,
  );
  zip.file("_rels/.rels", links("officeDocument", "xl/workbook.xml"));
  zip.file(
    "xl/workbook.xml",
    `<workbook xmlns="${sheet}" xmlns:r="${rel}"><sheets><sheet name="360" sheetId="1" r:id="rId1"/></sheets></workbook>`,
  );
  zip.file(
    "xl/_rels/workbook.xml.rels",
    links("worksheet", "worksheets/sheet1.xml"),
  );
  const rows = table
    .map(
      (row) =>
        "<row>" +
        row
          .map((v) =>
            typeof v === "number"
              ? "<c><v>" + v + "</v></c>"
              : '<c t="inlineStr"><is><t>' +
                String(v ?? "")
                  .replace(/[\x00-\x08\x0b-\x1f]/g, "")
                  .replaceAll("&", "&amp;")
                  .replaceAll("<", "&lt;")
                  .replaceAll(">", "&gt;") +
                "</t></is></c>",
          )
          .join("") +
        "</row>",
    )
    .join("");
  zip.file(
    "xl/worksheets/sheet1.xml",
    `<worksheet xmlns="${sheet}"><cols><col min="1" max="1" width="48" customWidth="1"/><col min="2" max="12" width="18" customWidth="1"/></cols><sheetData>${rows}</sheetData></worksheet>`,
  );
  download(
    await zip.generateAsync({
      type: "blob",
      mimeType:
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
    "xlsx",
  );
}
