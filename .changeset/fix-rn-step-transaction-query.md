---
'@lifi/sdk': patch
---

Keep `svmSponsor`, `jitoBundle` and `svmPriorityFeeLevel` on step transaction requests in environments whose `URLSearchParams` lacks `size`, such as React Native with `react-native-url-polyfill`.
