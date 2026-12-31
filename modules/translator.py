"""
Translation layer for Japanese mode.

Japanese detective questions are translated into English before KG reasoning.
Validated English suspect responses are translated into Japanese for display.
Both prompts enforce strict fact-preservation.
"""

import json

from modules.llm_client import llm

_QUESTION_PROMPT = """\
Translate the following detective's question into clear English for an internal murder mystery interrogation system.

Rules (strictly follow all):
- Do NOT answer the question.
- Do NOT add, remove, infer, or alter any factual content.
- Preserve times, uncertainty, accusations, names, locations, and evidence references exactly.
- Use the name mappings provided below for proper nouns.
- Return ONLY the translated English question. No explanation, no JSON wrapper.

{name_hint}Question to translate:
{text}"""


_RESPONSE_PROMPT = """\
Translate the following suspect's dialogue into natural Japanese.

Rules (strictly follow all):
- Do NOT add, remove, infer, or alter any factual content.
- Preserve uncertainty, evasiveness, and contradictions exactly as written.
- Preserve the character's tone (calm, nervous, blunt, defensive, etc.).
- Use the name mappings provided below for proper nouns.
- Return ONLY the translated dialogue. No explanation, no JSON wrapper.

{name_hint}Dialogue to translate:
{text}"""


_DISPLAY_TEXT_PROMPT = """\
Translate the following murder mystery game text into natural Japanese.

Rules (strictly follow all):
- Do NOT add, remove, infer, or alter any factual content.
- Preserve times, quantities, uncertainty, clues, locations, evidence, and names exactly in meaning.
- Use the name mappings provided below for proper nouns.
- Translate "red herring" or "misleading clue" as "ミスリード" (never literally as "赤い糸" or "赤い嘘").
- Keep the text concise and suitable for UI display.
- Return ONLY the translated Japanese text. No explanation, no JSON wrapper.

{name_hint}Text to translate:
{text}"""


def _format_name_hint(display_names: dict = None, reverse: bool = False) -> str:
    if not display_names:
        return ""

    if reverse:
        mappings = "\n".join(f'  "{ja}" -> "{en}"' for en, ja in display_names.items())
    else:
        mappings = "\n".join(f'  "{en}" -> "{ja}"' for en, ja in display_names.items())
    return f"Name mappings:\n{mappings}\n\n"


def translate_question_to_english(text: str, display_names: dict = None) -> str:
    name_hint = _format_name_hint(display_names, reverse=True)
    prompt = _QUESTION_PROMPT.format(name_hint=name_hint, text=text)
    return llm(prompt, temperature=0.2).strip()


def translate_response(text: str, display_names: dict = None) -> str:
    name_hint = _format_name_hint(display_names, reverse=False)
    prompt = _RESPONSE_PROMPT.format(name_hint=name_hint, text=text)
    return llm(prompt, temperature=0.3).strip()


_DISPLAY_TEXT_BATCH_PROMPT = """\
Translate each value in the following JSON object of murder mystery game texts into natural Japanese.

Rules (strictly follow all):
- Do NOT add, remove, infer, or alter any factual content.
- Preserve times, quantities, uncertainty, clues, locations, evidence, and names exactly in meaning.
- Use the name mappings provided below for proper nouns.
- Translate "red herring" or "misleading clue" as "ミスリード" (never literally as "赤い糸" or "赤い嘘").
- Keep each translation concise and suitable for UI display.
- Return ONLY a valid JSON object with the EXACT SAME string keys ("0", "1", ...), each mapped to the Japanese translation of that exact key's value. Never swap values between keys. No explanation, no markdown wrapper.

{name_hint}JSON object to translate:
{texts_json}"""


def translate_display_text(text: str, display_names: dict = None) -> str:
    if not text:
        return text
    name_hint = _format_name_hint(display_names, reverse=False)
    prompt = _DISPLAY_TEXT_PROMPT.format(name_hint=name_hint, text=text)
    return llm(prompt, temperature=0.2).strip()


def translate_display_texts(texts: list[str], display_names: dict = None) -> list[str]:
    """Translate multiple UI strings in a single LLM call using keyed JSON to prevent order swaps."""
    if not texts:
        return []
    if len(texts) == 1:
        return [translate_display_text(texts[0], display_names)]

    keyed_input = {str(i): t for i, t in enumerate(texts)}
    name_hint = _format_name_hint(display_names, reverse=False)
    prompt = _DISPLAY_TEXT_BATCH_PROMPT.format(
        name_hint=name_hint,
        texts_json=json.dumps(keyed_input, ensure_ascii=False),
    )
    raw = llm(prompt, temperature=0.2).strip()
    start = raw.find("{")
    end = raw.rfind("}")
    if start != -1 and end != -1 and end > start:
        try:
            parsed = json.loads(raw[start:end + 1])
            if (
                isinstance(parsed, dict)
                and all(str(i) in parsed and isinstance(parsed[str(i)], str) for i in range(len(texts)))
            ):
                return [parsed[str(i)].strip() for i in range(len(texts))]
        except json.JSONDecodeError:
            pass

    return [translate_display_text(t, display_names) for t in texts]
