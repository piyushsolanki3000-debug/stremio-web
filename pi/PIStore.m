#import "PIStore.h"
#import <Security/Security.h>
#import <sqlite3.h>

static NSData *JSONData(id value) {
    return value && [NSJSONSerialization isValidJSONObject:value]
        ? [NSJSONSerialization dataWithJSONObject:value options:0 error:nil] : nil;
}

static id ReadJSON(NSData *data) {
    return data.length ? [NSJSONSerialization JSONObjectWithData:data options:0 error:nil] : nil;
}

static BOOL SQL(sqlite3 *db, const char *sql) {
    return sqlite3_exec(db, sql, NULL, NULL, NULL) == SQLITE_OK;
}

static id Library(sqlite3 *db) {
    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, "SELECT json FROM library ORDER BY id", -1, &stmt, NULL) != SQLITE_OK) return nil;
    NSMutableArray *rows = [NSMutableArray array];
    int step;
    while ((step = sqlite3_step(stmt)) == SQLITE_ROW) {
        id row = ReadJSON([NSData dataWithBytes:sqlite3_column_blob(stmt, 0) length:sqlite3_column_bytes(stmt, 0)]);
        if (!row) break;
        [rows addObject:row];
    }
    sqlite3_finalize(stmt);
    return step == SQLITE_DONE ? rows : nil;
}

static BOOL WriteLibrary(sqlite3 *db, NSArray *rows, BOOL replace, BOOL enqueue) {
    if (![rows isKindOfClass:NSArray.class] || rows.count > 12000 || !SQL(db, "BEGIN IMMEDIATE")) return NO;
    BOOL ok = !replace || SQL(db, "DELETE FROM cloud_pending; DELETE FROM library");
    sqlite3_stmt *mark = NULL;
    if (enqueue && ok) ok=sqlite3_prepare_v2(db,"INSERT OR REPLACE INTO cloud_pending(id,stamp) VALUES(?,lower(hex(randomblob(16))))",-1,&mark,NULL)==SQLITE_OK;
    sqlite3_stmt *stmt = NULL;
    if (ok) ok = sqlite3_prepare_v2(db, "INSERT OR REPLACE INTO library(id,json) VALUES(?,?)", -1, &stmt, NULL) == SQLITE_OK;
    for (id row in rows) {
        if (!ok || ![row isKindOfClass:NSDictionary.class]) { ok = NO; break; }
        id key = row[@"_id"];
        NSData *data = JSONData(row);
        if (![key isKindOfClass:NSString.class] || ![key length] || [key length] > 160 ||
            !data.length || data.length > 262144) { ok = NO; break; }
        sqlite3_bind_text(stmt, 1, [key UTF8String], -1, SQLITE_TRANSIENT);
        sqlite3_bind_blob(stmt, 2, data.bytes, (int)data.length, SQLITE_TRANSIENT);
        ok = sqlite3_step(stmt) == SQLITE_DONE;
        sqlite3_reset(stmt);
        sqlite3_clear_bindings(stmt);
        if (ok && mark) {
            sqlite3_bind_text(mark,1,[key UTF8String],-1,SQLITE_TRANSIENT);
            ok=sqlite3_step(mark)==SQLITE_DONE;
            sqlite3_reset(mark);
            sqlite3_clear_bindings(mark);
        }
    }
    sqlite3_finalize(stmt);
    sqlite3_finalize(mark);
    if (ok && SQL(db, "COMMIT")) return YES;
    SQL(db, "ROLLBACK");
    return NO;
}

static BOOL PrepareDatabase(sqlite3 *db) {
    if (!SQL(db,"BEGIN IMMEDIATE")) return NO;
    sqlite3_stmt *query = NULL;
    int version = -1;
    if (sqlite3_prepare_v2(db,"PRAGMA user_version",-1,&query,NULL)==SQLITE_OK && sqlite3_step(query)==SQLITE_ROW)
        version=sqlite3_column_int(query,0);
    sqlite3_finalize(query);
    BOOL ok = version>=0 && version<=2 &&
        SQL(db,"CREATE TABLE IF NOT EXISTS library (id TEXT PRIMARY KEY NOT NULL,json BLOB NOT NULL);"
               "CREATE TABLE IF NOT EXISTS cloud_pending (id TEXT PRIMARY KEY NOT NULL,stamp TEXT NOT NULL)");
    if (ok && version<2)
        ok=SQL(db,"INSERT OR IGNORE INTO cloud_pending SELECT id, lower(hex(randomblob(16))) FROM library; PRAGMA user_version=2");
    if (ok && SQL(db,"COMMIT")) return YES;
    SQL(db,"ROLLBACK");
    return NO;
}

static NSDictionary *Pending(sqlite3 *db) {
    NSMutableDictionary *rows=[NSMutableDictionary dictionary];
    sqlite3_stmt *stmt=NULL;
    if(sqlite3_prepare_v2(db,"SELECT id,stamp FROM cloud_pending",-1,&stmt,NULL)!=SQLITE_OK)return nil;
    int step;
    while((step=sqlite3_step(stmt))==SQLITE_ROW){
        NSString *key=@((const char *)sqlite3_column_text(stmt,0));
        NSString *stamp=@((const char *)sqlite3_column_text(stmt,1));
        rows[key]=stamp;
    }
    sqlite3_finalize(stmt);
    return step==SQLITE_DONE?rows:nil;
}

static BOOL AckPending(sqlite3 *db,NSDictionary *rows){
    if(![rows isKindOfClass:NSDictionary.class]||!SQL(db,"BEGIN IMMEDIATE"))return NO;
    sqlite3_stmt *stmt=NULL;
    BOOL ok=sqlite3_prepare_v2(db,"DELETE FROM cloud_pending WHERE id=? AND stamp=?",-1,&stmt,NULL)==SQLITE_OK;
    for(NSString *key in rows){
        NSString *stamp=rows[key];
        if(!ok||![stamp isKindOfClass:NSString.class]){ok=NO;break;}
        sqlite3_bind_text(stmt,1,key.UTF8String,-1,SQLITE_TRANSIENT);
        sqlite3_bind_text(stmt,2,stamp.UTF8String,-1,SQLITE_TRANSIENT);
        ok=sqlite3_step(stmt)==SQLITE_DONE;
        sqlite3_reset(stmt);sqlite3_clear_bindings(stmt);
    }
    sqlite3_finalize(stmt);
    if(ok&&SQL(db,"COMMIT"))return YES;
    SQL(db,"ROLLBACK");
    return NO;
}

static id Addons(NSString *action, id value, NSString **error) {
    NSDictionary *query = @{(__bridge id)kSecClass:(__bridge id)kSecClassGenericPassword,
        (__bridge id)kSecAttrService:NSBundle.mainBundle.bundleIdentifier,
        (__bridge id)kSecAttrAccount:([action hasPrefix:@"subtitle"]?@"pi-open-subtitles-v1":([action hasPrefix:@"sync"]?@"pi-cloud-session-v1":@"pi-addon-configuration-v1"))};
    if ([action hasSuffix:@"Get"]) {
        NSMutableDictionary *lookup = [query mutableCopy];
        lookup[(__bridge id)kSecReturnData] = @YES;
        CFTypeRef ref = NULL;
        OSStatus status = SecItemCopyMatching((__bridge CFDictionaryRef)lookup, &ref);
        if (status == errSecItemNotFound) return [action hasPrefix:@"addons"]?@[]:@{};
        if (status == errSecSuccess) {
            id rows = ReadJSON(CFBridgingRelease(ref));
            if ([rows isKindOfClass:([action hasPrefix:@"addons"]?NSArray.class:NSDictionary.class)]) return rows;
        }
    } else {
        NSData *data = JSONData(value);
        if ([value isKindOfClass:([action hasPrefix:@"addons"]?NSArray.class:NSDictionary.class)] && [value count] <= 100 && data.length && data.length <= 524288) {
            NSDictionary *changes = @{(__bridge id)kSecValueData:data};
            OSStatus status = SecItemUpdate((__bridge CFDictionaryRef)query, (__bridge CFDictionaryRef)changes);
            if (status == errSecItemNotFound) {
                NSMutableDictionary *item = [query mutableCopy];
                [item addEntriesFromDictionary:changes];
                item[(__bridge id)kSecAttrAccessible] = (__bridge id)kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly;
                status = SecItemAdd((__bridge CFDictionaryRef)item, NULL);
            }
            if (status == errSecSuccess) return @YES;
        }
    }
    *error = @"Could not access secure configuration storage.";
    return nil;
}

void PIDataRequest(NSDictionary *message, void (^reply)(id, NSString *)) {
    static dispatch_queue_t queue;
    static sqlite3 *db;
    static dispatch_once_t once;
    dispatch_once(&once, ^{ queue = dispatch_queue_create("pi.personal-data", DISPATCH_QUEUE_SERIAL); });
    dispatch_async(queue, ^{
        NSString *error = nil;
        id result = nil;
        NSString *action = message[@"action"];
        if ([@[@"addonsGet",@"addonsPut",@"syncGet",@"syncPut",@"subtitleGet",@"subtitlePut"] containsObject:action ?: @""])
            result = Addons(action, message[@"value"], &error);
        else {
            if (!db) {
                NSURL *directory = [NSFileManager.defaultManager URLForDirectory:NSApplicationSupportDirectory
                    inDomain:NSUserDomainMask appropriateForURL:nil create:YES error:nil];
                NSURL *file = [directory URLByAppendingPathComponent:@"Independence.sqlite3"];
                if (!file || sqlite3_open_v2(file.fileSystemRepresentation, &db, SQLITE_OPEN_READWRITE | SQLITE_OPEN_CREATE, NULL) != SQLITE_OK ||
                    !PrepareDatabase(db)) {
                    if (db) sqlite3_close(db);
                    db = NULL;
                }
            }
            if (!db) error = @"Could not open the personal database.";
            else if ([action isEqual:@"libraryGet"]) result = Library(db);
            else if ([action isEqual:@"pendingGet"]) result = Pending(db);
            else if ([action isEqual:@"pendingAck"]) {if(AckPending(db,message[@"value"]))result=@YES;}
            else if ([action isEqual:@"libraryRemote"]) {
                NSDictionary *patch=[message[@"value"] isKindOfClass:NSDictionary.class]?message[@"value"]:nil;
                if(patch && [Library(db) isEqual:patch[@"expected"]] && WriteLibrary(db, patch[@"rows"], NO, NO))result=@YES;
                else error=@"Personal data changed during sync. Retry.";
            }
            else if ([action isEqual:@"libraryPut"] || [action isEqual:@"libraryRestore"]) {
                BOOL replace = [action isEqual:@"libraryRestore"];
                if (replace) {
                    NSArray *snapshot = Library(db);
                    NSURL *directory = [NSFileManager.defaultManager URLForDirectory:NSApplicationSupportDirectory
                        inDomain:NSUserDomainMask appropriateForURL:nil create:YES error:nil];
                    NSData *backup = JSONData(@{@"schema":@1, @"library":snapshot ?: @[]});
                    NSURL *file = [directory URLByAppendingPathComponent:@"PreRestore.json"];
                    if (!snapshot || !file || ![backup writeToURL:file options:NSDataWritingAtomic error:nil])
                        error = @"Could not save the pre-restore snapshot.";
                }
                if (!error && WriteLibrary(db, message[@"value"], replace, YES)) result = @YES;
            }
        }
        dispatch_async(dispatch_get_main_queue(), ^{ reply(result ?: NSNull.null, result ? @"" : error ?: @"Personal data operation failed."); });
    });
}
