/* HomeStock backup preparation. Never exports GitHub credentials or devices. */
(function(root){
  'use strict';
  function inspect(data,household){
    if(!data||data.format!=='homestock-backup'||data.version!==1||data.household!==household)throw new Error('household');
    if(!data.sync||!data.sync.doc||!data.sync.observed||!Array.isArray(data.images)||!Array.isArray(data.barcodes))throw new Error('invalid');
    root.GitHubSync.internals.validate(data.sync.doc);
    var snapshot=data.sync.observed;
    if(!Array.isArray(snapshot.items)||!Array.isArray(snapshot.shopping)||!Array.isArray(snapshot.barcodes)||!snapshot.monthly||typeof snapshot.monthly!=='object')throw new Error('invalid');
    var hashes=Object.create(null);
    data.images.forEach(function(image){
      if(!image||!/^[a-f0-9]{64}$/.test(image.hash)||!/^data:image\/(webp|jpeg|png);base64,/.test(image.full||'')||!/^data:image\/(webp|jpeg|png);base64,/.test(image.thumb||''))throw new Error('invalid-image');
      hashes[image.hash]=true;
    });
    var missing=[];
    snapshot.items.concat(snapshot.shopping,snapshot.barcodes).forEach(function(row){if(row.imageHash&&!hashes[row.imageHash]&&missing.indexOf(row.imageHash)<0)missing.push(row.imageHash);});
    return {items:snapshot.items.length,shopping:snapshot.shopping.length,images:data.images.length,missingImages:missing.length};
  }
  async function create(db,sync,household){
    if(!sync||!household)throw new Error('unavailable');
    var state=await sync.exportState();
    var barcodes=await Promise.all((state.observed.barcodes||[]).map(function(row){return db.getBarcode(row.barcode);}));
    if(barcodes.some(function(row){return !row;}))throw new Error('barcode-read');
    var equal=root.GitHubSync.internals.equal;
    if(barcodes.some(function(row,index){var metadata=Object.assign({},row);delete metadata.image;return !equal(metadata,state.observed.barcodes[index]);}))throw new Error('changed-during-backup');
    var images=await db.getAllImages();
    var after=await sync.exportState();
    if(!equal(state,after))throw new Error('changed-during-backup');
    var data={format:'homestock-backup',version:1,household:household,createdAt:new Date().toISOString(),sync:state,barcodes:barcodes,images:images};
    var summary=inspect(data,household);if(summary.missingImages)throw new Error('missing-images');
    return data;
  }
  root.HomeStockBackup={create:create,inspect:inspect};
})(typeof window!=='undefined'?window:globalThis);
