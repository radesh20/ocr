import os
import mimetypes
import base64
import pymupdf as fitz
from azure.core.credentials import AzureKeyCredential
from azure.ai.formrecognizer import DocumentAnalysisClient
from dotenv import load_dotenv

load_dotenv()

DI_ENDPOINT = os.getenv("AZURE_DI_ENDPOINT")
DI_KEY = os.getenv("AZURE_DI_KEY")
PDF_RENDER_SCALE = float(os.getenv("PDF_RENDER_SCALE", "1.35"))
PDF_MAX_PAGES = int(os.getenv("PDF_MAX_PAGES", "3"))

def _resolve_content_type(filename: str | None, content_type: str | None) -> str | None:
    if content_type:
        normalized = content_type.lower().strip()
        if normalized in {
            "application/pdf",
            "image/jpeg",
            "image/jpg",
            "image/png",
            "image/tiff",
            "image/bmp",
            "image/heif",
        }:
            return normalized

    if filename:
        guessed, _ = mimetypes.guess_type(filename)
        if guessed:
            return guessed

    return None


def _is_pdf(filename: str | None, content_type: str | None, file_bytes: bytes) -> bool:
    if content_type and "pdf" in content_type.lower():
        return True
    if filename and filename.lower().endswith(".pdf"):
        return True
    return file_bytes.startswith(b"%PDF")


def _analyze_bytes(client: DocumentAnalysisClient, analyze_bytes: bytes):
    poller = client.begin_analyze_document("prebuilt-invoice", document=analyze_bytes)
    return poller.result()


def _extract_quality_metrics(result):
    total_conf = 0
    word_count = 0
    for page in result.pages:
        if page.words:
            for word in page.words:
                total_conf += word.confidence
                word_count += 1
    avg_conf = total_conf / word_count if word_count > 0 else 0
    return word_count, avg_conf


def _build_structured_data(result, display_image_data_url: str | None = None):
    word_count, avg_conf = _extract_quality_metrics(result)

    # If confidence is below 80% or doc is blank, reject immediately.
    if word_count < 5 or avg_conf < 0.80:
        return {
            "status": "REJECTED",
            "reason": f"Poor image quality or unreadable document (Confidence: {int(avg_conf * 100)}%)"
        }

    structured_data = {
        "status": "OK",
        "extracted_fields": {},
        "raw_lines": [],
        "page_info": [],
        "display_image": display_image_data_url
    }

    if result.documents:
        for name, field in result.documents[0].fields.items():
            if field.value:
                polygon = []
                if field.bounding_regions:
                    for point in field.bounding_regions[0].polygon:
                        polygon.extend([point.x, point.y])
                structured_data["extracted_fields"][name] = {"value": str(field.value), "polygon": polygon}

    for page in result.pages:
        structured_data["page_info"].append(
            {
                "page_number": page.page_number,
                "width": page.width,
                "height": page.height,
                "unit": page.unit,
            }
        )
        for line in page.lines:
            polygon = []
            for point in line.polygon:
                polygon.extend([point.x, point.y])
            structured_data["raw_lines"].append(
                {"text": line.content, "polygon": polygon, "page_number": page.page_number}
            )

    return structured_data


def _build_structured_data_from_results(results, display_image_data_url: str | None = None):
    total_conf = 0
    word_count = 0

    for result in results:
        for page in result.pages:
            if page.words:
                for word in page.words:
                    total_conf += word.confidence
                    word_count += 1

    avg_conf = total_conf / word_count if word_count > 0 else 0
    if word_count < 5 or avg_conf < 0.80:
        return {
            "status": "REJECTED",
            "reason": f"Poor image quality or unreadable document (Confidence: {int(avg_conf * 100)}%)"
        }

    structured_data = {
        "status": "OK",
        "extracted_fields": {},
        "raw_lines": [],
        "page_info": [],
        "display_image": display_image_data_url
    }

    # Merge fields from all pages, preferring first non-empty value.
    for result in results:
        if result.documents:
            for name, field in result.documents[0].fields.items():
                if name in structured_data["extracted_fields"]:
                    continue
                if field.value:
                    polygon = []
                    if field.bounding_regions:
                        for point in field.bounding_regions[0].polygon:
                            polygon.extend([point.x, point.y])
                    structured_data["extracted_fields"][name] = {"value": str(field.value), "polygon": polygon}

    global_page_number = 1
    for result in results:
        for page in result.pages:
            structured_data["page_info"].append(
                {
                    "page_number": global_page_number,
                    "width": page.width,
                    "height": page.height,
                    "unit": page.unit,
                }
            )
            for line in page.lines:
                polygon = []
                for point in line.polygon:
                    polygon.extend([point.x, point.y])
                structured_data["raw_lines"].append(
                    {"text": line.content, "polygon": polygon, "page_number": global_page_number}
                )
            global_page_number += 1

    return structured_data


def extract_invoice_data(file_bytes: bytes, filename: str | None = None, content_type: str | None = None):
    client = DocumentAnalysisClient(endpoint=DI_ENDPOINT, credential=AzureKeyCredential(DI_KEY))
    if _is_pdf(filename, content_type, file_bytes):
        pdf_doc = fitz.open(stream=file_bytes, filetype="pdf")
        page_results = []
        first_page_image_data_url = None

        max_pages = min(pdf_doc.page_count, max(1, PDF_MAX_PAGES))
        for page_index in range(max_pages):
            page = pdf_doc.load_page(page_index)
            pix = page.get_pixmap(matrix=fitz.Matrix(PDF_RENDER_SCALE, PDF_RENDER_SCALE), alpha=False)
            page_png_bytes = pix.tobytes("png")
            result = _analyze_bytes(client, page_png_bytes)
            page_results.append(result)
            if first_page_image_data_url is None:
                first_page_image_data_url = (
                    "data:image/png;base64," + base64.b64encode(page_png_bytes).decode("utf-8")
                )

        pdf_doc.close()
        if not page_results:
            return {"status": "REJECTED", "reason": "PDF could not be processed."}
        return _build_structured_data_from_results(page_results, first_page_image_data_url)

    result = _analyze_bytes(client, file_bytes)
    return _build_structured_data(result)
