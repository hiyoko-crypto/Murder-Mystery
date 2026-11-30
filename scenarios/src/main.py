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
from auto_sceneraio import generate_scenario
from validator import validate_scenario
from prompt import MY_PROMPT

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
        default="scenarios/auto/",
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
        default="scenarios/data/",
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

    # 2. Model and API configuration arguments
    parser.add_argument(
        "--model",
        type=str,
        default="qwen3-32b",
        help="Model name (e.g., qwen3-32b or Qwen/Qwen2.5-7B).",
    )
    parser.add_argument(
        "--base-url",
        type=str,
        default="https://dashscope-intl.aliyuncs.com/compatible-mode/v1",
        help="API base URL (use http://localhost:11434/v1 for local Ollama/vLLM).",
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
        default="DASHSCOPE_API_KEY",
        help="Environment variable name storing the API key.",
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

    # Resolve API key: prioritize --api-key and write it to the target env var for generate_scenario
    if args.api_key is not None:
        os.environ[args.api_key_env] = args.api_key
    elif not os.getenv(args.api_key_env):
        # Fallback to "EMPTY" for local endpoints when no API key is provided
        if "localhost" in args.base_url or "127.0.0.1" in args.base_url:
            os.environ[args.api_key_env] = "EMPTY"
        else:
            raise ValueError(
                f"API key not found. Provide --api-key or set the {args.api_key_env} environment variable."
            )

    # Safely join file paths
    input_path = os.path.join(args.file_dir, args.input_file)
    output_path = os.path.join(args.file_dir, args.output_file)
    template_path = os.path.join(args.data_dir, args.template_file)
    example_path = (
        os.path.join(args.data_dir, args.example_file) if args.example_file else None
    )

    # Check if input JSON is missing or empty; if so, initialize {}
    ensure_valid_input_json(input_path)

    print(f"Generating scenario with model [{args.model}] ({args.base_url})...")
    result = generate_scenario(
        prompt=MY_PROMPT,
        input_file=input_path,
        template_json=template_path,
        example_json=example_path,
        output_path=output_path,
        model=args.model,
        base_url=args.base_url,
        api_key_env=args.api_key_env,
        model_kwargs={"reasoning_effort": "none"}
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