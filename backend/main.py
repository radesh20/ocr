import asyncio
import os
import logging
from datetime import datetime
from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from services.azure_di import extract_invoice_data
from services.llm_agent import run_validation_agent

app = FastAPI(title="Sony AP Batch Validation API")
logger = logging.getLogger("sony-invoice-api")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Concurrency Limit: Only allow 5 invoices to be processed at the exact same time
MAX_CONCURRENT = 5
semaphore = asyncio.Semaphore(MAX_CONCURRENT)

# Ensure the local invoices folder exists
os.makedirs("invoices", exist_ok=True)

@app.post("/api/validate-invoice")
async def validate_invoice(file: UploadFile = File(...)):
    # Use the semaphore to limit parallel processing
    async with semaphore:
        try:
            file_bytes = await file.read()
            
            # 1. Save the file locally
            timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
            safe_filename = f"{timestamp}_{file.filename}"
            filepath = os.path.join("invoices", safe_filename)
            
            with open(filepath, "wb") as f:
                f.write(file_bytes)
            
            # 2. Run Azure DI (Using to_thread so it doesn't block other parallel files)
            ocr_data = await asyncio.to_thread(
                extract_invoice_data,
                file_bytes,
                file.filename,
                file.content_type,
            )
            
            # Check Quality (Rule AA1)
            if ocr_data.get("status") == "REJECTED":
                return {
                    "status": "REJECTED",
                    "filename": file.filename,
                    "reason": ocr_data["reason"]
                }
            
            # 3. Run GPT-4o Agent
            validation_report = await asyncio.to_thread(run_validation_agent, ocr_data)

            # Return only report + minimal OCR metadata to keep payload small.
            ocr_meta = {
                "display_image": ocr_data.get("display_image"),
                "page_info": ocr_data.get("page_info", []),
            }
            
            return {
                "status": "SUCCESS",
                "filename": file.filename,
                "report": validation_report,
                "ocr_data": ocr_meta
            }

        except Exception as e:
            if "InvalidContent" in str(e) or "UnsupportedMediaType" in str(e):
                raise HTTPException(
                    status_code=400,
                    detail="Unsupported or invalid file. For PDF, use a non-password-protected PDF with readable text/image pages.",
                )
            logger.exception("Invoice processing failed for file: %s", file.filename)
            raise HTTPException(status_code=500, detail=str(e))

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
