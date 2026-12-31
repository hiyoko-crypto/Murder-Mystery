'''
main function used to generate and validate detective scenarios
USAGE: python main.py
NEEDED: a json file to fill, a template, an example(chosen). the model(local or remote)
TODO: a way to auto-generate seed for json file(e.g. the content or a thought of scenario)
if there is null input, more than 32b model may work. if there are some beautiful seeds as input, more than 14b model is recommended
'''


import os
import json
import argparse
from pathlib import Path
from auto_scenario import generate_scenario
from validator import validate_scenario
from prompt import MY_PROMPT

SCENARIOS_DIR = Path(__file__).resolve().parents[1]

def ensure_valid_input_json(input_path: str) -> None:
    """Create an empty JSON file ({}) if the target file does not exist or is empty."""
    # Ensure parent directories exist (e.g., scenarios/auto/)
    parent_dir = os.path.dirname(input_path)
    if parent_dir:
        os.makedirs(parent_dir, exist_ok=True)

    is_empty = False

    if not os.path.exists(input_path) or os.path.getsize(input_path) == 0:
        is_empty = True
    else:
        with open(input_path, "r", encoding="utf-8") as f:
            content = f.read().strip()
            if not content:
                is_empty = True
            else:
                try:
                    data = json.loads(content)
                    # Also treat an empty dict/list/null as empty input
                    if not data:
                        is_empty = True
                except json.JSONDecodeError:
                    raise ValueError(f"Input file '{input_path}' contains invalid JSON.")

    if is_empty:
        with open(input_path, "w", encoding="utf-8") as f:
            json.dump({}, f, indent=2)
        print(f"Input file was missing or empty; initialized an empty JSON at: {input_path}")

def parse_args():
    parser = argparse.ArgumentParser(
        description="Generate and validate mystery game knowledge graphs."
    )

    # 1. Directory and file arguments
    parser.add_argument(
        "--file-dir",
        type=str,
        default=str(SCENARIOS_DIR / "auto"),
        help="Directory containing input and output scenario files.",
    )
    parser.add_argument(
        "--input-file",
        type=str,
        default="input.json",
        help="Input seed or draft JSON filename. If none, the generator will create a null scenario.",
    )
    parser.add_argument(
        "--output-file",
        type=str,
        default="generated.json",
        help="Output filename for the generated complete knowledge graph.",
    )
    parser.add_argument(
        "--data-dir",
        type=str,
        default=str(SCENARIOS_DIR / "data"),
        help="Directory containing template and example JSON files.",
    )
    parser.add_argument(
        "--template-file",
        type=str,
        default="template.json",
        help="Template JSON filename.",
    )
    parser.add_argument(
        "--example-file",
        type=str,
        default=None,
        help="Optional example JSON filename (e.g., the_final_act.json).",
    )
    parser.add_argument(
        "--seed-file",
        type=str,
        default=None,
        help="Optional UTF-8 text file in --data-dir containing the scenario premise and requirements.",
    )

    # 2. Model and API configuration arguments
    parser.add_argument(
        "--model",
        type=str,
        required=True,
        help="Model name exposed by the API server (match vLLM --served-model-name).",
    )
    parser.add_argument(
        "--base-url",
        type=str,
        default="http://127.0.0.1:8000/v1",
        help="OpenAI-compatible API base URL (default is local vLLM).",
    )
    parser.add_argument(
        "--api-key",
        type=str,
        default=None,
        help="API key string (falls back to --api-key-env if omitted).",
    )
    parser.add_argument(
        "--api-key-env",
        type=str,
        default="OPENAI_API_KEY",
        help="Environment variable name storing the API key.",
    )
    parser.add_argument(
        "--no-json-mode",
        action="store_true",
        help="Disable response_format=json_object if the model/server does not support it.",
    )

    # 3. Validator behavior arguments
    parser.add_argument(
        "--strict-inquiry",
        action="store_true",
        help="Enable strict inquiry mode (sets assume_all_character_knowledge_obtainable=False).",
    )

    return parser.parse_args()


def main():
    args = parse_args()

    # Safely join file paths
    input_path = os.path.join(args.file_dir, args.input_file)
    output_path = os.path.join(args.file_dir, args.output_file)
    template_path = os.path.join(args.data_dir, args.template_file)
    example_path = (
        os.path.join(args.data_dir, args.example_file) if args.example_file else None
    )
    seed_text = None
    if args.seed_file:
        seed_path = os.path.join(args.data_dir, args.seed_file)
        seed_text = Path(seed_path).read_text(encoding="utf-8")
        if not seed_text.strip():
            raise ValueError(f"Seed file '{seed_path}' is empty.")

    # Check if input JSON is missing or empty; if so, initialize {}
    ensure_valid_input_json(input_path)

    print(f"Generating scenario with model [{args.model}] ({args.base_url})...")
    result = generate_scenario(
        prompt=MY_PROMPT,
        input_file=input_path,
        template_json=template_path,
        seed_text=seed_text,
        example_json=example_path,
        output_path=output_path,
        model=args.model,
        api_key=args.api_key,
        api_key_env=args.api_key_env,
        base_url=args.base_url,
        json_mode=not args.no_json_mode,
    )

    # Ensure the generated JSON is saved to disk if generate_scenario returns a dict without writing
    if not os.path.exists(output_path) and isinstance(result, dict):
        with open(output_path, "w", encoding="utf-8") as f:
            json.dump(result, f, ensure_ascii=False, indent=2)

    print(f"Scenario saved to: {output_path}\nRunning solvability validation...")

    # Run validator (the second argument is a boolean flag)
    assume_obtainable = not args.strict_inquiry
    report = validate_scenario(
        output_path,
        assume_all_character_knowledge_obtainable=assume_obtainable,
    )

    print("\n=== Validation Report ===")
    print("Status:", report["status"])
    print("Score:", report["score"])
    print("Proof Groups:", json.dumps(report["proof_groups"], ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
