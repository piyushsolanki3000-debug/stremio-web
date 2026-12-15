#include "../lab/SLPacketStorage.h"
#include "../lab/SLRangePolicy.h"
#include <assert.h>

int main(void) {
    const char bytes[32] = {0};
    assert(SLPacketFitsStorage(bytes, 32, bytes, 32));
    assert(SLPacketFitsStorage(bytes + 6, 26, bytes, 32));
    assert(!SLPacketFitsStorage(bytes + 6, 27, bytes, 32));
    assert(!SLPacketFitsStorage(bytes + 32, 1, bytes, 32));
    assert(!SLPacketFitsStorage(bytes, SIZE_MAX, bytes, 32));
    assert(!SLPacketFitsStorage(NULL, 1, bytes, 32));
    int64_t count, length;
    assert(SLParseRange("bytes 10-19/25", 10, 10, &count, &length));
    assert(count == 10 && length == 25);
    assert(SLParseRange("bytes 20-24/25", 20, 10, &count, &length));
    assert(count == 5 && length == 25);
    assert(!SLParseRange("bytes 10-14/25", 10, 10, &count, &length));
    assert(!SLParseRange("bytes 10-19/25 x", 10, 10, &count, &length));
    assert(!SLParseRange("bytes 9-19/25", 10, 11, &count, &length));
    assert(!SLParseRange("bytes 10-20/25", 10, 10, &count, &length));
    assert(!SLParseRange("bytes 0-1/9223372036854775808", 0, 2, &count, &length));
    assert(!SLParseRange("bytes 1-1/1", 1, 1, &count, &length));
    assert(!SLParseRange("bytes 10-19/*", 10, 10, &count, &length));
    return 0;
}
