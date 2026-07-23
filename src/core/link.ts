import fs from "node:fs";
import path from "node:path";
import type { LinkMethod } from "./agents.js";

export interface LinkResult {
  target: string;
  source: string;
  method: LinkMethod | "skip" | "exists";
  ok: boolean;
  message?: string;
}

/**
 * Materialize source dir at target via symlink or recursive copy.
 * Replaces existing agnes-managed links; refuses to clobber unrelated trees unless force.
 */
export function materializeDir(
  source: string,
  target: string,
  method: LinkMethod,
  opts: { force?: boolean } = {},
): LinkResult {
  const absSource = path.resolve(source);
  const absTarget = path.resolve(target);

  if (!fs.existsSync(absSource)) {
    return {
      target: absTarget,
      source: absSource,
      method: "skip",
      ok: false,
      message: `source missing: ${absSource}`,
    };
  }

  fs.mkdirSync(path.dirname(absTarget), { recursive: true });

  if (fs.existsSync(absTarget) || isSymlink(absTarget)) {
    const existing = describeExisting(absTarget);
    if (existing.kind === "symlink") {
      const resolved = safeReadlink(absTarget);
      const resolvedAbs = resolved
        ? path.resolve(path.dirname(absTarget), resolved)
        : null;
      if (resolvedAbs === absSource) {
        return {
          target: absTarget,
          source: absSource,
          method: "exists",
          ok: true,
          message: "already linked",
        };
      }
      // Replace stale symlink
      fs.unlinkSync(absTarget);
    } else if (existing.kind === "dir") {
      if (!opts.force && !isEmptyDir(absTarget) && !isManagedMarker(absTarget)) {
        return {
          target: absTarget,
          source: absSource,
          method: "skip",
          ok: false,
          message:
            "target exists and is not empty (use --force to replace, or import first)",
        };
      }
      fs.rmSync(absTarget, { recursive: true, force: true });
    } else if (existing.kind === "file") {
      if (!opts.force) {
        return {
          target: absTarget,
          source: absSource,
          method: "skip",
          ok: false,
          message: "target is a file (use --force to replace)",
        };
      }
      fs.unlinkSync(absTarget);
    }
  }

  if (method === "symlink") {
    const rel = path.relative(path.dirname(absTarget), absSource);
    const linkPath = rel.length > 0 ? rel : absSource;
    try {
      fs.symlinkSync(linkPath, absTarget, "dir");
      writeManagedMarker(path.dirname(absTarget));
      return {
        target: absTarget,
        source: absSource,
        method: "symlink",
        ok: true,
      };
    } catch (err) {
      // Fallback to copy on platforms that reject dir symlinks
      const msg = err instanceof Error ? err.message : String(err);
      copyDir(absSource, absTarget);
      writeManagedMarker(absTarget);
      return {
        target: absTarget,
        source: absSource,
        method: "copy",
        ok: true,
        message: `symlink failed (${msg}); copied instead`,
      };
    }
  }

  copyDir(absSource, absTarget);
  writeManagedMarker(absTarget);
  return {
    target: absTarget,
    source: absSource,
    method: "copy",
    ok: true,
  };
}

function isSymlink(p: string): boolean {
  try {
    return fs.lstatSync(p).isSymbolicLink();
  } catch {
    return false;
  }
}

function safeReadlink(p: string): string | null {
  try {
    return fs.readlinkSync(p);
  } catch {
    return null;
  }
}

function describeExisting(p: string): { kind: "symlink" | "dir" | "file" | "missing" } {
  try {
    const st = fs.lstatSync(p);
    if (st.isSymbolicLink()) return { kind: "symlink" };
    if (st.isDirectory()) return { kind: "dir" };
    return { kind: "file" };
  } catch {
    return { kind: "missing" };
  }
}

function isEmptyDir(p: string): boolean {
  try {
    return fs.readdirSync(p).filter((n) => n !== ".agnes-managed").length === 0;
  } catch {
    return false;
  }
}

function isManagedMarker(p: string): boolean {
  return fs.existsSync(path.join(p, ".agnes-managed"));
}

function writeManagedMarker(dirOrParent: string): void {
  // For symlink targets, marker sits next to skills parent when possible
  const markerDir = fs.existsSync(dirOrParent) && fs.statSync(dirOrParent).isDirectory()
    ? dirOrParent
    : path.dirname(dirOrParent);
  try {
    if (fs.existsSync(markerDir) && fs.statSync(markerDir).isDirectory()) {
      // Only write inside copy targets that ARE the skills dir
      if (path.basename(markerDir) === "skills" || isManagedMarker(markerDir)) {
        fs.writeFileSync(
          path.join(markerDir, ".agnes-managed"),
          `managed-by: agnes\nupdated: ${new Date().toISOString()}\n`,
          "utf8",
        );
      }
    }
  } catch {
    // non-fatal
  }
}

export function copyDir(src: string, dest: string): void {
  fs.mkdirSync(dest, { recursive: true });
  for (const ent of fs.readdirSync(src, { withFileTypes: true })) {
    if (ent.name === ".agnes-managed") continue;
    const from = path.join(src, ent.name);
    const to = path.join(dest, ent.name);
    if (ent.isDirectory()) {
      copyDir(from, to);
    } else if (ent.isSymbolicLink()) {
      const link = fs.readlinkSync(from);
      fs.symlinkSync(link, to);
    } else {
      fs.copyFileSync(from, to);
    }
  }
}

export function relDisplay(cwd: string, abs: string): string {
  const rel = path.relative(cwd, abs);
  return rel.startsWith("..") ? abs : rel || ".";
}
