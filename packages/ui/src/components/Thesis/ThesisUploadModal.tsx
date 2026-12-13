// packages/ui/src/components/Thesis/ThesisUploadModal.tsx
//
// Admin-only modal for uploading a thesis directly into the catalog
// (e.g. legacy hard-copy theses from previous years). The caller gates
// visibility with RBAC (`canUpload` on ThesisCatalog) — this component
// only handles the form.
import { useRef, useState } from "react";
import { FileText, Plus, UploadCloud, X } from "lucide-react";
import { Modal, ModalHeader } from "../common/Modal";
import { Alert } from "../common/Alert";
import { Button } from "../Button";
import { Input } from "../Input";
import { Textarea } from "../common/Textarea";

const MAX_FILE_SIZE_MB = 25;

export interface ThesisUploadInput {
    title: string;
    abstract: string;
    file: File;
    /** One entry per author, from the dynamic rows below (trimmed, non-empty). */
    authors: string[];
    /** 4-digit publication year. */
    publicationYear: string;
    /**
     * Author-name withholding: the names stay in the catalog and the PDF but
     * never reach MonteAI, its embeddings or its vector index. Set here when
     * the authors' consent covers discovery-only use.
     */
    authorsWithheld: boolean;
}

interface ThesisUploadModalProps {
    isOpen: boolean;
    onClose: () => void;
    onSubmit: (input: ThesisUploadInput) => void;
    /** Disables the submit button and shows a progress state while the upload runs. */
    submitting?: boolean;
    /** Server-side error (e.g. duplicate title conflict) surfaced inside the modal. */
    error?: string | null;
    /** Success message — when set, the modal switches to a confirmation view. */
    success?: string | null;
}

function formatFileSize(bytes: number) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function ThesisUploadModal({ isOpen, ...props }: ThesisUploadModalProps) {
    // Render nothing while closed so the form state below starts fresh
    // on every open (the inner form unmounts when the modal closes).
    if (!isOpen) return null;
    return <ThesisUploadForm {...props} />;
}

function ThesisUploadForm({
    onClose,
    onSubmit,
    submitting = false,
    error = null,
    success = null,
}: Omit<ThesisUploadModalProps, "isOpen">) {
    const [title, setTitle] = useState("");
    // Dynamic author rows — one name per row, starts with a single empty row.
    const [authors, setAuthors] = useState<string[]>([""]);
    const [publicationYear, setPublicationYear] = useState("");
    const [authorsWithheld, setAuthorsWithheld] = useState(false);
    const [abstract, setAbstract] = useState("");
    const [file, setFile] = useState<File | null>(null);
    const [fileError, setFileError] = useState<string | null>(null);
    const [isDragging, setIsDragging] = useState(false);
    const inputRef = useRef<HTMLInputElement>(null);

    const currentYear = new Date().getFullYear();
    const cleanedAuthors = authors.map((a) => a.trim()).filter(Boolean);
    const trimmedYear = publicationYear.trim();
    const yearValid =
        /^\d{4}$/.test(trimmedYear) &&
        Number(trimmedYear) >= 1900 &&
        Number(trimmedYear) <= currentYear;

    const handleFile = (selected: File | null | undefined) => {
        if (!selected) return;
        if (selected.type !== "application/pdf") {
            setFileError("Please upload a PDF file.");
            return;
        }
        if (selected.size > MAX_FILE_SIZE_MB * 1024 * 1024) {
            setFileError(`File must be under ${MAX_FILE_SIZE_MB}MB.`);
            return;
        }
        setFileError(null);
        setFile(selected);
    };

    const canSubmit =
        title.trim().length > 0 &&
        cleanedAuthors.length > 0 &&
        yearValid &&
        abstract.trim().length > 0 &&
        file !== null &&
        !submitting;

    const handleSubmit = () => {
        if (!canSubmit || !file) return;
        onSubmit({
            title: title.trim(),
            authors: cleanedAuthors,
            publicationYear: trimmedYear,
            abstract: abstract.trim(),
            authorsWithheld,
            file,
        });
    };

    const setAuthorAt = (index: number, value: string) =>
        setAuthors((prev) => prev.map((a, i) => (i === index ? value : a)));

    const addAuthor = () => setAuthors((prev) => [...prev, ""]);

    const removeAuthor = (index: number) =>
        setAuthors((prev) =>
            // Keep at least one row so the field never disappears.
            prev.length > 1 ? prev.filter((_, i) => i !== index) : [""],
        );

    // Confirmation view: the upload landed — show the success Alert and wait
    // for an explicit Done instead of silently closing the dialog.
    if (success) {
        return (
            <Modal isOpen onClose={onClose} size="md">
                <ModalHeader onClose={onClose}>
                    <div className="min-w-0">
                        <p className="text-base font-semibold leading-tight text-on-surface">
                            Upload Thesis
                        </p>
                    </div>
                </ModalHeader>
                <div className="p-6">
                    <Alert variant="success" title="Upload successful" message={success} />
                </div>
                <div className="flex justify-end border-t border-outline/10 bg-surface-container-low/50 px-4 py-3 sm:px-6 sm:py-4">
                    <Button variant="primary" onClick={onClose} className="sm:w-auto">
                        Done
                    </Button>
                </div>
            </Modal>
        );
    }

    return (
        <Modal isOpen onClose={onClose} size="lg">
            <ModalHeader onClose={onClose}>
                <div className="min-w-0">
                    <p className="text-base font-semibold leading-tight text-on-surface">
                        Upload Thesis
                    </p>
                    <p className="truncate text-xs font-normal text-on-surface-variant">
                        Add a thesis document to the catalog — it is indexed for
                        MonteAI right after upload.
                    </p>
                </div>
            </ModalHeader>

            <div className="flex max-h-[70vh] min-h-0 flex-col overflow-y-auto p-6">
                <div className="flex flex-col gap-5">
                    <div className="flex flex-col gap-1.5">
                        <label className="block text-sm font-medium text-on-surface">
                            Title
                        </label>
                        <Input
                            value={title}
                            onChange={(e) => setTitle(e.target.value)}
                            placeholder="e.g. A Web-Based Research Repository for Colegio de Montalban"
                            maxLength={255}
                            disabled={submitting}
                        />
                    </div>

                    <div className="flex flex-col gap-1.5">
                        <label className="block text-sm font-medium text-on-surface">
                            Authors
                        </label>
                        <div className="flex flex-col gap-2">
                            {authors.map((author, index) => (
                                <div key={index} className="flex items-center gap-2">
                                    <Input
                                        value={author}
                                        onChange={(e) =>
                                            setAuthorAt(index, e.target.value)
                                        }
                                        placeholder={
                                            index === 0
                                                ? "e.g. Juan Dela Cruz"
                                                : "Add another author"
                                        }
                                        disabled={submitting}
                                    />
                                    <button
                                        type="button"
                                        aria-label={`Remove author ${index + 1}`}
                                        onClick={() => removeAuthor(index)}
                                        disabled={submitting || authors.length === 1}
                                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-on-surface-variant transition-colors hover:bg-error/10 hover:text-error disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-on-surface-variant"
                                    >
                                        <X className="h-4 w-4" />
                                    </button>
                                </div>
                            ))}
                        </div>
                        <button
                            type="button"
                            onClick={addAuthor}
                            disabled={submitting}
                            className="mt-1 flex w-fit items-center gap-1.5 text-sm font-semibold text-primary transition-opacity hover:opacity-70 disabled:opacity-50"
                        >
                            <Plus className="h-4 w-4" />
                            Add author
                        </button>
                    </div>

                    <div className="flex flex-col gap-1.5 rounded-lg border border-outline-variant bg-surface-container-low p-3">
                        <label className="flex cursor-pointer items-start gap-2.5">
                            <input
                                type="checkbox"
                                checked={authorsWithheld}
                                onChange={(event) => setAuthorsWithheld(event.target.checked)}
                                disabled={submitting}
                                className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
                            />
                            <span className="min-w-0">
                                <span className="block text-sm font-medium text-on-surface">
                                    Withhold author names from MonteAI
                                </span>
                                <span className="mt-0.5 block text-xs text-on-surface-variant">
                                    The names stay visible in the catalog and the PDF, but never
                                    reach the AI assistant, its search index or generated
                                    citations. Use when the authors' consent does not cover
                                    AI indexing.
                                </span>
                            </span>
                        </label>
                    </div>

                    <div className="flex flex-col gap-1.5">
                        <label className="block text-sm font-medium text-on-surface">
                            Publication year
                        </label>
                        <Input
                            value={publicationYear}
                            onChange={(e) => setPublicationYear(e.target.value)}
                            placeholder={`e.g. ${currentYear - 1}`}
                            inputMode="numeric"
                            maxLength={4}
                            className="w-40"
                            disabled={submitting}
                        />
                        {trimmedYear.length > 0 && !yearValid && (
                            <p className="text-xs text-error">
                                Enter a 4-digit year between 1900 and {currentYear}.
                            </p>
                        )}
                    </div>

                    <Textarea
                        label="Abstract"
                        value={abstract}
                        onChange={(e) => setAbstract(e.target.value)}
                        placeholder="Paste or type the thesis abstract."
                        rows={6}
                        helperText="Used by MonteAI's retrieval pipeline to answer research questions."
                        disabled={submitting}
                    />

                    <div className="flex flex-col gap-1.5">
                        <span className="block text-sm font-medium text-on-surface">
                            Thesis document
                        </span>

                        <input
                            ref={inputRef}
                            type="file"
                            accept="application/pdf"
                            className="hidden"
                            onChange={(event) => {
                                handleFile(event.target.files?.[0] ?? null);
                                // Allow re-selecting the same file after a Remove.
                                event.target.value = "";
                            }}
                        />

                        {!file ? (
                            <div
                                onDragOver={(event) => {
                                    event.preventDefault();
                                    setIsDragging(true);
                                }}
                                onDragLeave={() => setIsDragging(false)}
                                onDrop={(event) => {
                                    event.preventDefault();
                                    setIsDragging(false);
                                    handleFile(event.dataTransfer.files?.[0] ?? null);
                                }}
                                onClick={() => !submitting && inputRef.current?.click()}
                                className={`flex flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed px-6 py-8 text-center cursor-pointer transition-colors ${
                                    isDragging
                                        ? "border-primary bg-primary/5"
                                        : "border-outline-variant bg-surface-container-low"
                                }`}
                            >
                                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 text-primary">
                                    <UploadCloud className="h-5 w-5" />
                                </div>
                                <p className="text-sm font-semibold text-primary leading-tight">
                                    Drag &amp; drop the thesis document
                                    <br />
                                    or click to browse
                                </p>
                                <div className="flex gap-2">
                                    <span className="rounded-full border border-outline-variant px-3 py-1 text-[11px] font-semibold text-on-surface-variant">
                                        PDF
                                    </span>
                                    <span className="rounded-full border border-outline-variant px-3 py-1 text-[11px] font-semibold text-on-surface-variant">
                                        MAX {MAX_FILE_SIZE_MB}MB
                                    </span>
                                </div>
                            </div>
                        ) : (
                            <div className="flex items-center justify-between rounded-xl border border-primary/40 px-4 py-3">
                                <div className="flex min-w-0 items-center gap-3">
                                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-error/10 text-error">
                                        <FileText className="h-5 w-5" />
                                    </div>
                                    <div className="min-w-0">
                                        <p className="truncate text-sm font-semibold text-on-surface">
                                            {file.name}
                                        </p>
                                        <p className="text-xs text-on-surface-variant">
                                            {formatFileSize(file.size)}
                                        </p>
                                    </div>
                                </div>
                                <div className="flex shrink-0 gap-4 text-[11px] font-semibold uppercase tracking-wide">
                                    <button
                                        type="button"
                                        onClick={() => inputRef.current?.click()}
                                        disabled={submitting}
                                        className="text-primary hover:opacity-70 disabled:opacity-50"
                                    >
                                        Replace
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setFile(null);
                                            setFileError(null);
                                        }}
                                        disabled={submitting}
                                        className="text-error hover:opacity-70 disabled:opacity-50"
                                    >
                                        Remove
                                    </button>
                                </div>
                            </div>
                        )}

                        {fileError && <p className="text-xs text-error">{fileError}</p>}
                    </div>

                    {error && (
                        <Alert variant="error" title="Upload failed" message={error} />
                    )}
                </div>
            </div>

            <div className="flex flex-col-reverse gap-2 border-t border-outline/10 bg-surface-container-low/50 px-4 py-3 sm:flex-row sm:items-center sm:justify-end sm:gap-3 sm:px-6 sm:py-4">
                <Button
                    variant="ghost"
                    onClick={onClose}
                    disabled={submitting}
                    className="w-full border border-outline/30 shadow-sm sm:w-auto"
                >
                    Cancel
                </Button>
                <Button
                    variant="primary"
                    onClick={handleSubmit}
                    disabled={!canSubmit}
                    className="inline-flex w-full items-center justify-center gap-2 shadow-sm sm:w-auto"
                >
                    {submitting ? "Uploading..." : "Upload Thesis"}
                </Button>
            </div>
        </Modal>
    );
}
