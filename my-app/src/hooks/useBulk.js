import { useEffect, useMemo, useRef, useState } from "react";
import QRCodeStyling from "qr-code-styling";
import { buildQrOptions } from "../lib/qr.js";
import { saveBlob } from "../lib/api.js";
import {
  BULK_TYPE_MAP,
  buildBulkJobs,
  buildManifest,
  buildZip,
  columnLabels,
  decodeCsvBytes,
  detectColumns,
  detectHeader,
  MAX_CSV_BYTES,
  parseCsv,
  SAMPLE_CSV,
  zipFileName,
} from "../lib/bulk.js";

const CSV_EXTENSIONS = /\.(csv|tsv|txt)$/i;

// One code of the batch, rendered with the design captured when the export started
async function renderCode(job, style, size, extension) {
  const qr = new QRCodeStyling(
    buildQrOptions({ data: job.data, style, size, type: extension === "svg" ? "svg" : "canvas" })
  );
  return qr.getRawData(extension);
}

/**
 * State for bulk mode: the loaded CSV, the column mapping, the validated jobs
 * and the ZIP export. Everything stays in the browser.
 */
export default function useBulk({ style }) {
  const [source, setSource] = useState(null); // { name, rows, columnCount, delimiterName, warnings }
  const [mapping, setMapping] = useState(null); // { hasHeader, contentColumn, nameColumn, typeId }
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [progress, setProgress] = useState(null); // { done, total } while exporting
  const [notice, setNotice] = useState(null); // { tone, text } after an export
  const controllerRef = useRef(null);

  // Stop a running export if the panel goes away
  useEffect(() => () => controllerRef.current?.abort(), []);

  const hasLogo = Boolean(style.logo);
  const result = useMemo(() => {
    if (!source || !mapping) return null;
    return buildBulkJobs({ rows: source.rows, ...mapping, ecLevel: style.ecLevel, hasLogo });
  }, [source, mapping, style.ecLevel, hasLogo]);

  const labels = useMemo(
    () => (source && mapping ? columnLabels(source.rows, source.columnCount, mapping.hasHeader) : []),
    [source, mapping]
  );

  const loadText = async (text, name) => {
    setLoading(true);
    setLoadError("");
    setNotice(null);
    try {
      const parsed = await parseCsv(text);
      if (parsed.rows.length === 0) {
        setLoadError("That CSV has no rows. Add one link or text per row and try again.");
        return false;
      }
      const hasHeader = detectHeader(parsed.rows);
      if (hasHeader && parsed.rows.length === 1) {
        setLoadError("That CSV only has a header row. Add the content below it.");
        return false;
      }
      setSource({ name, ...parsed });
      setMapping({ hasHeader, ...detectColumns(parsed.rows, parsed.columnCount, hasHeader) });
      return true;
    } catch (err) {
      console.error(err);
      setLoadError("That file could not be read as CSV. Check the format and try again.");
      return false;
    } finally {
      setLoading(false);
    }
  };

  const loadFile = async (file) => {
    if (!file) return false;
    if (!CSV_EXTENSIONS.test(file.name) && !/csv|text\/plain|tab-separated/.test(file.type)) {
      setLoadError("Choose a .csv file (comma, semicolon or tab separated).");
      return false;
    }
    if (file.size > MAX_CSV_BYTES) {
      setLoadError("That file is over 1 MB. Bulk mode handles up to 200 codes at a time.");
      return false;
    }
    try {
      return await loadText(decodeCsvBytes(await file.arrayBuffer()), file.name);
    } catch (err) {
      console.error(err);
      setLoadError("That file could not be read. Try saving it again as CSV.");
      return false;
    }
  };

  const loadSample = () => loadText(SAMPLE_CSV, "sample.csv");

  const downloadSample = () =>
    // The BOM lets Excel open the file as UTF-8
    saveBlob(new Blob([`\uFEFF${SAMPLE_CSV}\r\n`], { type: "text/csv;charset=utf-8" }), "qr-studio-bulk-template.csv");

  const clear = () => {
    controllerRef.current?.abort();
    setSource(null);
    setMapping(null);
    setLoadError("");
    setNotice(null);
  };

  const updateMapping = (patch) => {
    setNotice(null);
    setMapping((m) => {
      const next = { ...m, ...patch };
      // A different header choice changes what the columns hold: detect again
      if ("hasHeader" in patch && patch.hasHeader !== m.hasHeader) {
        return { ...next, ...detectColumns(source.rows, source.columnCount, patch.hasHeader), typeId: m.typeId };
      }
      return next;
    });
  };

  const generate = async ({ extension, size }) => {
    const jobs = result?.jobs ?? [];
    if (progress || jobs.length === 0) return;
    const controller = new AbortController();
    controllerRef.current = controller;
    const design = style; // later style edits don't change a running export
    const typeLabel = BULK_TYPE_MAP[mapping.typeId].label;
    setNotice(null);
    setProgress({ done: 0, total: jobs.length });
    try {
      const zip = await buildZip({
        jobs,
        extension,
        manifest: buildManifest(jobs, extension, typeLabel),
        signal: controller.signal,
        render: (job) => renderCode(job, design, size, extension),
        onProgress: (done, total) => setProgress({ done, total }),
      });
      const name = zipFileName();
      saveBlob(zip, name);
      const skipped = result.errors.length;
      setNotice({
        tone: "success",
        text: `Downloaded ${name} with ${jobs.length} ${extension.toUpperCase()} code${jobs.length === 1 ? "" : "s"}${
          skipped ? `. ${skipped} invalid row${skipped === 1 ? " was" : "s were"} skipped` : ""
        }.`,
      });
      return true;
    } catch (err) {
      if (err?.name === "AbortError") {
        setNotice({ tone: "info", text: "Export cancelled. No file was saved." });
      } else {
        console.error(err);
        setNotice({ tone: "error", text: "The ZIP could not be created. Please try again." });
      }
      return false;
    } finally {
      controllerRef.current = null;
      setProgress(null);
    }
  };

  const cancel = () => controllerRef.current?.abort();

  return {
    source,
    mapping,
    labels,
    result,
    loading,
    loadError,
    progress,
    notice,
    loadFile,
    loadText,
    loadSample,
    downloadSample,
    clear,
    updateMapping,
    generate,
    cancel,
  };
}
