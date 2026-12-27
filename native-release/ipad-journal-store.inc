// Additive journal table. Old clients still open the same user_version.
static id PIJournal(sqlite3 *db, NSString *action, id value) {
    if (!SQL(db,"CREATE TABLE IF NOT EXISTS viewing_journal (id TEXT PRIMARY KEY NOT NULL, session TEXT NOT NULL, stamp INTEGER NOT NULL, deleted INTEGER NOT NULL, dirty INTEGER NOT NULL, json BLOB NOT NULL);"
                "CREATE INDEX IF NOT EXISTS viewing_session ON viewing_journal(session,stamp);"
                "CREATE INDEX IF NOT EXISTS viewing_timeline ON viewing_journal(stamp DESC,id) WHERE deleted=0;"
                "CREATE INDEX IF NOT EXISTS viewing_pending ON viewing_journal(stamp) WHERE dirty=1;")) return nil;
    sqlite3_stmt *stmt=NULL;
    if ([action isEqual:@"journalStats"]) {
        NSDictionary *stats=nil;
        const char *query="SELECT COUNT(DISTINCT CASE WHEN deleted=0 THEN session END),"
            "SUM(CASE WHEN deleted=0 THEN 1 ELSE 0 END),SUM(dirty),"
            "SUM(CASE WHEN deleted=1 AND id=session THEN 1 ELSE 0 END),"
            "SUM(CASE WHEN deleted=1 AND id<>session THEN 1 ELSE 0 END) FROM viewing_journal";
        if(sqlite3_prepare_v2(db,query,-1,&stmt,NULL)==SQLITE_OK&&sqlite3_step(stmt)==SQLITE_ROW)
            stats=@{@"storedSessions":@(sqlite3_column_int64(stmt,0)),@"storedEvents":@(sqlite3_column_int64(stmt,1)),
                @"pending":@(sqlite3_column_int64(stmt,2)),@"sessionTombstones":@(sqlite3_column_int64(stmt,3)),
                @"eventTombstones":@(sqlite3_column_int64(stmt,4))};
        sqlite3_finalize(stmt);
        return stats;
    }
    if ([action isEqual:@"journalGet"] || [action isEqual:@"journalPending"]) {
        BOOL pending=[action isEqual:@"journalPending"];
        NSInteger offset=[value isKindOfClass:NSNumber.class] ? MAX(0,[value integerValue]) : 0;
        const char *query=pending ?
            "SELECT json FROM viewing_journal WHERE dirty=1 ORDER BY stamp LIMIT 60 OFFSET ?" :
            "SELECT json FROM viewing_journal WHERE deleted=0 AND NOT EXISTS(SELECT 1 FROM viewing_journal tomb WHERE tomb.id=viewing_journal.session AND tomb.deleted=1) ORDER BY stamp DESC,id LIMIT 120 OFFSET ?";
        if(sqlite3_prepare_v2(db,query,-1,&stmt,NULL)!=SQLITE_OK)return nil;
        sqlite3_bind_int64(stmt,1,offset);
        NSMutableArray *rows=[NSMutableArray new];
        int step;
        while((step=sqlite3_step(stmt))==SQLITE_ROW){
            id row=ReadJSON([NSData dataWithBytes:sqlite3_column_blob(stmt,0) length:sqlite3_column_bytes(stmt,0)]);
            if(!row)break;
            [rows addObject:row];
        }
        sqlite3_finalize(stmt);
        return step==SQLITE_DONE?rows:nil;
    }
    NSArray *rows=[value isKindOfClass:NSArray.class]?value:nil;
    if(!rows||rows.count>120||!SQL(db,"BEGIN IMMEDIATE"))return nil;
    BOOL ack=[action isEqual:@"journalAck"], remote=[action isEqual:@"journalRemote"];
    const char *query=ack?"UPDATE viewing_journal SET dirty=0 WHERE id=? AND stamp=?":
        "INSERT OR REPLACE INTO viewing_journal(id,session,stamp,deleted,dirty,json) "
        "SELECT ?,?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM viewing_journal WHERE id=? AND "
        "(deleted>? OR (deleted=? AND stamp>=?)))";
    BOOL ok=sqlite3_prepare_v2(db,query,-1,&stmt,NULL)==SQLITE_OK;
    for(id row in rows){
        if(!ok||![row isKindOfClass:NSDictionary.class]){ok=NO;break;}
        id key=row[@"id"], session=row[@"session"], stamp=row[@"stamp"];
        if(![key isKindOfClass:NSString.class]||[key length]!=36||![[NSUUID alloc] initWithUUIDString:key]||
           ![session isKindOfClass:NSString.class]||[session length]!=36||![[NSUUID alloc] initWithUUIDString:session]||
           ![stamp isKindOfClass:NSNumber.class]||[stamp longLongValue]<=0){ok=NO;break;}
        BOOL deleted=[row[@"deleted"] respondsToSelector:@selector(boolValue)]&&[row[@"deleted"] boolValue];
        NSData *data=JSONData(row);
        if(!data.length||data.length>8192){ok=NO;break;}
        sqlite3_bind_text(stmt,1,[key UTF8String],-1,SQLITE_TRANSIENT);
        if(ack)sqlite3_bind_int64(stmt,2,[stamp longLongValue]);
        else {
            sqlite3_bind_text(stmt,2,[session UTF8String],-1,SQLITE_TRANSIENT);
            sqlite3_bind_int64(stmt,3,[stamp longLongValue]);
            sqlite3_bind_int(stmt,4,deleted);sqlite3_bind_int(stmt,5,!remote);
            sqlite3_bind_blob(stmt,6,data.bytes,(int)data.length,SQLITE_TRANSIENT);
            sqlite3_bind_text(stmt,7,[key UTF8String],-1,SQLITE_TRANSIENT);
            sqlite3_bind_int(stmt,8,deleted);sqlite3_bind_int(stmt,9,deleted);
            sqlite3_bind_int64(stmt,10,[stamp longLongValue]);
        }
        ok=sqlite3_step(stmt)==SQLITE_DONE;
        sqlite3_reset(stmt);sqlite3_clear_bindings(stmt);
    }
    sqlite3_finalize(stmt);
    if(ok&&SQL(db,"COMMIT"))return @YES;
    SQL(db,"ROLLBACK");return nil;
}
