#import "PITransfer.h"
#import <CommonCrypto/CommonCrypto.h>
#import <Security/Security.h>

// Version 1 uses PBKDF2-SHA256 and AES-256-CBC encrypt-then-HMAC-SHA256.
// The authenticated bytes are version, salt, IV and ciphertext in that order.
static const NSUInteger MaxPayload = 768 * 1024;
static const NSUInteger HeaderSize = 33;
static const NSUInteger TagSize = 32;
static const unsigned Rounds = 600000;

static NSData *PIBlockCrypt(CCOperation operation, NSData *input, const uint8_t *key, const uint8_t *iv) {
    NSMutableData *output = [NSMutableData dataWithLength:input.length + kCCBlockSizeAES128];
    size_t size = 0;
    if (CCCrypt(operation, kCCAlgorithmAES, kCCOptionPKCS7Padding, key, kCCKeySizeAES256, iv,
                input.bytes, input.length, output.mutableBytes, output.length, &size) != kCCSuccess) return nil;
    output.length = size;
    return output;
}

static id PIEncrypt(NSDictionary *payload, NSData *password) {
    if (![payload isKindOfClass:NSDictionary.class] || ![NSJSONSerialization isValidJSONObject:payload]) return nil;
    NSData *plain = [NSJSONSerialization dataWithJSONObject:payload options:0 error:NULL];
    if (!plain.length || plain.length > MaxPayload) return nil;
    uint8_t header[33] = {1}, keys[64], tag[32];
    if (SecRandomCopyBytes(kSecRandomDefault, sizeof(header) - 1, header + 1) != errSecSuccess) return nil;
    int result = CCKeyDerivationPBKDF(kCCPBKDF2, password.bytes, password.length, header + 1, 16,
                                     kCCPRFHmacAlgSHA256, Rounds, keys, sizeof(keys));
    NSData *cipher = result == kCCSuccess ? PIBlockCrypt(kCCEncrypt, plain, keys, header + 17) : nil;
    NSMutableData *envelope = nil;
    if (cipher) {
        envelope = [NSMutableData dataWithBytes:header length:sizeof(header)];
        [envelope appendData:cipher];
        CCHmac(kCCHmacAlgSHA256, keys + 32, 32, envelope.bytes, envelope.length, tag);
        [envelope appendBytes:tag length:sizeof(tag)];
    }
    memset_s(keys, sizeof(keys), 0, sizeof(keys));
    return envelope ? @{@"format":@"stremio-lite-pi-transfer", @"data":[envelope base64EncodedStringWithOptions:0]} : nil;
}

static id PIDecrypt(NSDictionary *wrapper, NSData *password) {
    if (![wrapper isKindOfClass:NSDictionary.class] || ![wrapper[@"format"] isEqual:@"stremio-lite-pi-transfer"]) return nil;
    NSString *base64 = wrapper[@"data"];
    if (![base64 isKindOfClass:NSString.class] || base64.length > 2 * MaxPayload) return nil;
    NSData *data = [[NSData alloc] initWithBase64EncodedString:base64 options:0];
    if (data.length < HeaderSize + TagSize + 16 || data.length > HeaderSize + TagSize + MaxPayload + 16) return nil;
    const uint8_t *bytes = data.bytes;
    NSUInteger signedSize = data.length - TagSize, cipherSize = signedSize - HeaderSize;
    if (bytes[0] != 1 || cipherSize % 16) return nil;
    uint8_t keys[64], tag[32];
    int result = CCKeyDerivationPBKDF(kCCPBKDF2, password.bytes, password.length, bytes + 1, 16,
                                     kCCPRFHmacAlgSHA256, Rounds, keys, sizeof(keys));
    NSData *plain = nil;
    if (result == kCCSuccess) {
        CCHmac(kCCHmacAlgSHA256, keys + 32, 32, bytes, signedSize, tag);
        volatile uint8_t difference = 0;
        for (NSUInteger i = 0; i < TagSize; i++) difference |= tag[i] ^ bytes[signedSize + i];
        if (!difference) {
            NSData *cipher = [data subdataWithRange:NSMakeRange(HeaderSize, cipherSize)];
            plain = PIBlockCrypt(kCCDecrypt, cipher, keys, bytes + 17);
        }
    }
    memset_s(keys, sizeof(keys), 0, sizeof(keys));
    if (!plain.length || plain.length > MaxPayload) return nil;
    id payload = [NSJSONSerialization JSONObjectWithData:plain options:0 error:NULL];
    return [payload isKindOfClass:NSDictionary.class] ? payload : nil;
}

id PITransfer(NSString *action, NSDictionary *input) {
    if (![input isKindOfClass:NSDictionary.class]) return nil;
    NSString *text = input[@"password"];
    if (![text isKindOfClass:NSString.class] || text.length < 12 || text.length > 256) return nil;
    NSData *password = [text dataUsingEncoding:NSUTF8StringEncoding];
    if (!password.length) return nil;
    if ([action isEqual:@"transferEncrypt"]) return PIEncrypt(input[@"payload"], password);
    if ([action isEqual:@"transferDecrypt"]) return PIDecrypt(input[@"payload"], password);
    return nil;
}
