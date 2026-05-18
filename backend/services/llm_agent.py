import os
import json
from openai import OpenAI
from dotenv import load_dotenv

load_dotenv()

# Initialize standard OpenAI client for Azure Foundry /v1/ endpoints
client = OpenAI(
    base_url=os.getenv("AZURE_FOUNDRY_ENDPOINT"),
    api_key=os.getenv("AZURE_FOUNDRY_KEY")
)

MODEL_NAME = os.getenv("AZURE_FOUNDRY_MODEL", "gpt-4o")
MAX_RAW_LINES_FOR_LLM = 60
MAX_LINE_TEXT_CHARS = 140
RETRY_RAW_LINES_FOR_LLM = 35
MAX_PAYLOAD_CHARS = 28000

def load_system_prompt() -> str:
    """
    Reads the system prompt template and rules from the config folder.
    Injects the rules into the prompt template dynamically.
    """
    # Get absolute paths to the config folder
    base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    prompt_path = os.path.join(base_dir, "config", "system_prompt.txt")
    rules_path = os.path.join(base_dir, "config", "rules.json")

    # 1. Read the rules JSON
    with open(rules_path, "r", encoding="utf-8") as f:
        rules_list = json.load(f)

    # 2. Format the rules into a readable string for GPT
    rules_text = ""
    for rule in rules_list:
        rules_text += f"- {rule['id']} ({rule['name']}): {rule['description']}\n"

    # 3. Read the prompt template
    with open(prompt_path, "r", encoding="utf-8") as f:
        prompt_template = f.read()

    # 4. Inject the rules into the template
    final_prompt = prompt_template.replace("{RULES}", rules_text)
    
    return final_prompt


def run_validation_agent(ocr_data: dict) -> dict:
    """
    Sends the structured OCR data to GPT-4o to run AP validations.
    """
    # Load the dynamic prompt
    system_prompt = load_system_prompt()

    # Build a compact payload for LLM to avoid context overrun.
    compact_data = {
        "status": ocr_data.get("status"),
        "extracted_fields": {},
        "page_info": ocr_data.get("page_info", []),
        "raw_lines": []
    }

    # Do NOT send display_image (base64) to LLM; it can be very large.
    # Also remove polygons from prompt payload; they are high-volume and not needed for rule reasoning.
    for name, field in ocr_data.get("extracted_fields", {}).items():
        compact_data["extracted_fields"][name] = {
            "value": field.get("value")
        }

    raw_lines = ocr_data.get("raw_lines", [])
    for line in raw_lines[:MAX_RAW_LINES_FOR_LLM]:
        polygon = line.get("polygon", [])
        compact_polygon = []
        for point in polygon[:8]:
            try:
                compact_polygon.append(round(float(point), 2))
            except Exception:
                compact_polygon.append(point)
        compact_data["raw_lines"].append(
            {
                "text": str(line.get("text", ""))[:MAX_LINE_TEXT_CHARS],
                "polygon": compact_polygon,
                "page_number": line.get("page_number"),
            }
        )

    def _call_model(payload_obj: dict):
        payload_str = json.dumps(payload_obj, ensure_ascii=False)
        return client.chat.completions.create(
            model=MODEL_NAME,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": f"Please analyze this invoice data:\n{payload_str}"}
            ],
            response_format={"type": "json_object"},
        )

    # Hard cap payload size by dropping tail lines until under budget.
    while len(json.dumps(compact_data, ensure_ascii=False)) > MAX_PAYLOAD_CHARS and compact_data["raw_lines"]:
        compact_data["raw_lines"].pop()

    try:
        response = _call_model(compact_data)
    except Exception as exc:
        # Retry once with more aggressive truncation on context overrun.
        if "context_length_exceeded" in str(exc):
            compact_retry = dict(compact_data)
            compact_retry["raw_lines"] = compact_data["raw_lines"][:RETRY_RAW_LINES_FOR_LLM]
            while len(json.dumps(compact_retry, ensure_ascii=False)) > MAX_PAYLOAD_CHARS and compact_retry["raw_lines"]:
                compact_retry["raw_lines"].pop()
            response = _call_model(compact_retry)
        else:
            raise

    result_str = response.choices[0].message.content or ""
    try:
        return json.loads(result_str)
    except json.JSONDecodeError as exc:
        preview = result_str[:300]
        raise ValueError(f"LLM returned non-JSON output: {preview}") from exc
