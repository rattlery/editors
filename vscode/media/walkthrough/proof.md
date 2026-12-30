# Check a first proof

A contract says what a function requires and ensures. A new project already holds one:

```rattle
pub fn low_half(x: u32) -> u32
    ensures { result ≤ 65535 }
{
    x % 65536
}
```

**Check proofs** has the compiler check it. That needs x86-64 Linux, WSL or a remote.
