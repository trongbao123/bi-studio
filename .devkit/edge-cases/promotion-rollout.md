# Companion release edge cases

| Case | Expected result |
|---|---|
| Caption asset differs from review | Hold batch |
| Clips overlap or reach 60 seconds | Reject plan before encoding |
| Source lacks a verifiable spoken line | Keep production pending |
| One vertical fails review | Its upload is held; other excerpts retain their state |
| YouTube acknowledgement is ambiguous | Reconcile without retrying the external write |
| Parent replaced after upload | Hide promotion controls tied to old asset |
| Old editing bundle lacks score gain | Restore prior gain |
