var phoneLibraryPending = null;

function phoneLibraryKey() {
  return nativeOwner ? 'litePhoneMembership:' + nativeOwner : '';
}

function phoneLibraryWrites(key) {
  try { return key ? JSON.parse(localStorage.getItem(key) || '{}') || {} : {}; }
  catch (error) { return {}; }
}

function phoneLibraryRead(path, body, rows) {
  if (path !== 'datastoreGet' || body.collection !== 'libraryItem' ||
      body.authKey !== auth || !Array.isArray(rows)) return rows;
  var writes = phoneLibraryWrites(phoneLibraryKey());
  var merged = rows.map(function (row) {
    var saved = writes[row._id];
    if (!saved || (Date.parse(row._mtime) || 0) > Date.parse(saved._mtime)) return row;
    return Object.assign({}, row, {removed:saved.removed, temp:false, _mtime:saved._mtime});
  });
  if (phoneLibraryPending && phoneLibraryPending.account === auth) {
    var item = phoneLibraryPending.item;
    merged = merged.map(function (row) {
      return row._id === item._id ? Object.assign({},row,{removed:item.removed,temp:false}) : row;
    });
  }
  return merged;
}

function phoneLibraryButton(button, present) {
  var label = present ? 'Remove from library' : 'Add to library';
  button.setAttribute('aria-pressed', String(present));
  button.setAttribute('aria-label', label);
  button.title = label;
}

function phoneRemoveLibrary(button, id) {
  var item = libraryItems.find(function(row){return row._id === id && !row.removed && !row.temp;});
  if (!item) return;
  var status = button.parentNode.parentNode.querySelector('.phoneLibraryStatus');
  if (!auth || syncBusy || phoneLibraryPending) {
    if (status) status.textContent = 'Library is syncing. Try again in a moment.';
    return;
  }
  var account = auth, key = phoneLibraryKey(), previous = item;
  var pending = {account:account,item:Object.assign({},item,{removed:true,temp:false})};
  phoneLibraryPending = pending;
  syncBusy = true;
  homeProgressEpoch++;
  function update(row) {
    libraryItems = libraryItems.filter(function(entry){return entry._id!==id;}).concat(row);
    phoneRenderLibrary(libraryItems);
    renderContinue();
    if (!el('cwPanel').hidden) renderCwVertical();
    Array.prototype.forEach.call(document.querySelectorAll('.libraryIcon[data-phone-library-id]'),function(control){
      if (control.getAttribute('data-phone-library-id') !== id) return;
      control.disabled = phoneLibraryPending === pending;
      phoneLibraryButton(control,!row.removed&&!row.temp);
    });
  }
  function done(error, row) {
    if (phoneLibraryPending !== pending) return;
    phoneLibraryPending = null;
    syncBusy = false;
    if (auth !== account) return;
    homeProgressEpoch++;
    if (!error) {
      try {
        var saved = phoneLibraryWrites(key);
        saved[id] = {_mtime:row._mtime,removed:row.removed};
        if (key) localStorage.setItem(key,JSON.stringify(saved));
      } catch (ignore) {}
    }
    update(error ? previous : row);
    if (status) status.textContent = error ? 'Could not remove from Library. Try again.' : '';
  }
  if (status) status.textContent = '';
  update(pending.item);
  api('datastoreGet',{authKey:account,collection:'libraryItem',ids:[],all:true},function(error,rows){
    if (error || !Array.isArray(rows) || account!==auth) { done(true); return; }
    var remote = rows.find(function(row){return row._id===id;});
    if (!remote) { done(true); return; }
    var timestamp = new Date(Math.max(Date.now(),(Date.parse(remote._mtime)||0)+1)).toISOString();
    var change = Object.assign({},remote,{removed:true,temp:false,_mtime:timestamp});
    api('datastorePut',{authKey:account,collection:'libraryItem',changes:[change]},function(error){
      done(!!error,change);
    });
  });
}
