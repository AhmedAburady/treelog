use std::path::PathBuf;

use clap::Parser;

#[derive(Parser, Debug)]
#[command(name = "declutter", version, about)]
pub struct Cli {
    /// Directory to index
    #[arg(default_value = ".")]
    pub path: PathBuf,

    /// Output file path [default: <PATH>/declutter.json]
    #[arg(short, long, conflicts_with = "stdout")]
    pub output: Option<PathBuf>,

    /// Print JSON to stdout instead of writing a file
    #[arg(long)]
    pub stdout: bool,

    /// Maximum directory depth to traverse (0 = unlimited)
    #[arg(short = 'd', long, default_value_t = 3)]
    pub max_depth: usize,

    /// Include hidden files and directories (names starting with '.')
    #[arg(long)]
    pub include_hidden: bool,
}
