#ifndef SL_RANGE_POLICY_H
#define SL_RANGE_POLICY_H
#include <stdbool.h>
#include <stdint.h>
#include <string.h>

static inline bool SLRangeNumber(const char **cursor, int64_t *number) {
    const char *p = *cursor;
    if (*p < '0' || *p > '9') return false;
    int64_t value = 0;
    do {
        int digit = *p++ - '0';
        if (value > (INT64_MAX - digit) / 10) return false;
        value = value * 10 + digit;
    } while (*p >= '0' && *p <= '9');
    *cursor = p;
    *number = value;
    return true;
}

static inline bool SLParseRange(const char *value, int64_t requested,
                                int64_t window, int64_t *count, int64_t *length) {
    if (!value || strncmp(value, "bytes ", 6) || requested < 0 || window <= 0) return false;
    const char *p = value + 6;
    int64_t start, end, total;
    if (!SLRangeNumber(&p, &start) || *p++ != '-' ||
        !SLRangeNumber(&p, &end) || *p++ != '/' ||
        !SLRangeNumber(&p, &total) || *p != '\0' ||
        start != requested || end < start || total <= end || end - start >= window) return false;
    // A partial response must end at the requested boundary or EOF.
    if (end - start + 1 != window && total != end + 1) return false;
    *count = end - start + 1;
    *length = total;
    return true;
}
#endif
