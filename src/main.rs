mod cli;

use std::fs;
use std::path::Path;
use std::process::Command;

use anyhow::{Context, Result, bail};
use clap::Parser;
use jiff::tz::TimeZone;

use treelog::{DEFAULT_OUTPUT_NAME, IGNORE_FILENAME, ScanOptions, resolve_output_path, scan};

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
            if cli.commit {
                commit_snapshot(&root, cli.message.as_deref())?;
            }
        }
        None => print!("{json}"),
    }

    Ok(())
}

fn commit_snapshot(root: &Path, custom_message: Option<&str>) -> Result<()> {
    let mut paths = vec![DEFAULT_OUTPUT_NAME];
    if root.join(IGNORE_FILENAME).exists() {
        paths.push(IGNORE_FILENAME);
    }
    let mut add_args = vec!["add", "-f", "--"];
    add_args.extend(&paths);

    let add_status = Command::new("git")
        .arg("-C")
        .arg(root)
        .args(&add_args)
        .status()
        .context("failed to run git add")?;
    if !add_status.success() {
        bail!("git add failed (is {} a git repository?)", root.display());
    }

    let diff_status = Command::new("git")
        .arg("-C")
        .arg(root)
        .args(["diff", "--cached", "--quiet", "--"])
        .args(&paths)
        .status()
        .context("failed to check staged changes")?;

    if diff_status.success() {
        return Ok(());
    }

    let msg = custom_message.unwrap_or("treelog: update snapshot");
    let commit_status = Command::new("git")
        .arg("-C")
        .arg(root)
        // Only Treelog's files: anything else the user staged stays staged.
        .args(["commit", "-m", msg, "--only", "--"])
        .args(&paths)
        .status()
        .context("failed to run git commit")?;
    if !commit_status.success() {
        bail!("git commit failed");
    }

    Ok(())
}
