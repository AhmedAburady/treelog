mod cli;

use std::fs;

use anyhow::{Context, Result};
use clap::Parser;
use jiff::tz::TimeZone;

use declutter::{DEFAULT_OUTPUT_NAME, ScanOptions, resolve_output_path, scan};

fn main() -> Result<()> {
    let cli = cli::Cli::parse();
    let root = cli
        .path
        .canonicalize()
        .with_context(|| format!("failed to access path: {}", cli.path.display()))?;

    let target_output = if cli.stdout {
        None
    } else {
        Some(cli.output.unwrap_or_else(|| root.join(DEFAULT_OUTPUT_NAME)))
    };

    let opts = ScanOptions {
        max_depth: if cli.max_depth == 0 {
            None
        } else {
            Some(cli.max_depth)
        },
        include_hidden: cli.include_hidden,
        output_path: resolve_output_path(target_output.as_deref()),
        tz: TimeZone::system(),
    };

    let index = scan(&root, &opts)?;
    let mut json = serde_json::to_string_pretty(&index)?;
    json.push('\n');

    match target_output {
        Some(out_path) => {
            fs::write(&out_path, json)
                .with_context(|| format!("failed to write output to {}", out_path.display()))?;
        }
        None => print!("{json}"),
    }

    Ok(())
}
