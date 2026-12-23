(function(){
  var params = new URLSearchParams(location.search);
  var hasReg = params.get('reg') === '1';
  var wa = params.get('wa') === '1' ? '081234567890' : null;
  var full = params.get('full') === '1';
  var reg = hasReg ? {id:'r1', user_id:'u1', status:'draft', nama:'Ahmad Fauzan', jenjang:'SMP', registration_number:'PSB-2027-0012', updated_at:'2026-12-23T00:00:00Z'} : null;
  if (reg && full) Object.assign(reg, {tempat_lahir:'Tasikmalaya', tanggal_lahir:'2014-03-15', agama:'Islam', jenis_kelamin:'Laki-laki', asal_sekolah:'SDN 1 Culamega', alamat_santri:'Kp. Contoh RT 01/02', provinsi:'JAWA BARAT', kabupaten_kota:'KABUPATEN TASIKMALAYA', kecamatan:'CULAMEGA', kelurahan:'CINTABODAS', alamat_rt_rw:'01/02', wa_santri:'081200000000', nama_ayah:'Ayah Contoh', nama_ibu:'Ibu Contoh', wa_orangtua:'081300000000', alamat_orangtua:'Kp. Contoh', sumber_informasi:'Instagram pesantren', motivasi_santri:'Ingin menghafal Al-Quran', motivasi_orangtua:'Pendidikan adab', nilai_rapor_semester_1:85, nilai_rapor_semester_2:86, nilai_rapor_semester_3:87, nilai_rapor_semester_4:88, nilai_rapor_semester_5:89, pernyataan_setuju:true});
  function builder(table){
    var b = {};
    ['select','eq','in','order','update','insert','upsert','delete','limit','neq'].forEach(function(m){ b[m]=function(){return b;}; });
    function result(){
      if (table==='profiles') return {data:{role:'pendaftar', whatsapp:wa}, error:null};
      if (table==='registrations') return {data:reg, error:null};
      if (table==='registration_documents') return {data:[], error:null};
      return {data:null, error:null};
    }
    b.maybeSingle=function(){return Promise.resolve(result());};
    b.single=function(){return Promise.resolve(result());};
    b.then=function(res,rej){return Promise.resolve(result()).then(res,rej);};
    return b;
  }
  var client = {
    auth:{
      getSession:function(){return Promise.resolve({data:{session:{user:{id:'u1',email:'calon.wali.santri@gmail.com',user_metadata:{full_name:'Calon Wali'}}}}});},
      getUser:function(){return Promise.resolve({data:{user:{id:'u1',email:'calon.wali.santri@gmail.com'}}});},
      onAuthStateChange:function(){return {data:{subscription:{unsubscribe:function(){}}}};},
      signOut:function(){return Promise.resolve({});}
    },
    from:builder,
    storage:{from:function(){return {upload:function(){return Promise.resolve({data:{},error:null});},createSignedUrl:function(){return Promise.resolve({data:{signedUrl:'#'},error:null});},remove:function(){return Promise.resolve({error:null});}};}}
  };
  window.supabase = {createClient:function(){return client;}};
})();
