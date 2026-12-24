/**
 * Ứng dụng Vật Lý Trị Liệu 3D (vatlitrilieu.pages.dev)
 * Giao diện KOH nổi mềm hai chế độ Sáng / Tối.
 * Tích hợp: Mô hình giải phẫu 3D toàn thân, cơ chi tiết, điểm mốc xương 3D,
 * chuyển động hoạt hoạ, bảng tra nhanh và trắc nghiệm giải phẫu chức năng.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

// =========================================================================
// 1. TIỆN ÍCH CHUẨN HOÁ TIẾNG VIỆT (ĐỔI Đ/đ -> d TRƯỚC KHI BỎ DẤU)
// =========================================================================
function chuanHoaTiengViet(chuoi = '') {
  return String(chuoi)
    .replace(/Đ/g, 'D')
    .replace(/đ/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function chuanHoaTenLuoi(ten = '') {
  return String(ten).toLowerCase().replace(/[^a-z0-9]/g, '');
}

function thoatHTML(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// =========================================================================
// 2. TRẠNG THÁI ỨNG DỤNG
// =========================================================================
const TEN_VUNG_QUIZ = {
  random: '20 câu ngẫu nhiên',
  shoulder: 'Vai - Cánh tay',
  elbow: 'Khuỷu - Cẳng tay',
  hand: 'Bàn tay',
  hip: 'Hông - Đùi',
  knee: 'Gối - Cẳng chân',
  foot: 'Bàn chân',
  trunk: 'Nhóm cơ thân',
  head: 'Nhóm đầu mặt',
};

const trangThai = {
  cheDo: 'muscular-whole', // muscular-whole | skeletal-whole | muscle-detail | bone-landmarks | movements
  duLieuCoToanThan: null,
  duLieuXuongToanThan: null,
  danhMuc: null,
  nganHangQuiz: [],

  // Trạng thái 3D hiện tại
  moHinhHienTai: null, // đối tượng đang hiển thị (toàn thân hoặc mục trong danh mục)
  nhomHienTai: [],
  tuDienNhan: new Map(), // key chuẩn hoá -> { keyGoc, name, latinName, groupId, groupName }
  danhSachLuoi: [], // mảng mesh trong cảnh hiện tại
  nhomAn: new Set(),
  luoiAn: new Set(),
  luoiDangChon: null, // key chuẩn hoá
  diemMocDangChon: null,
  hienDiemMoc: true,
  cheDoLopSau: false,
  dangPhatHoatHoa: true,
  tocDoHoatHoa: 1.0,
  khoangCachGoc: 2.8,

  // Trạng thái trắc nghiệm
  vungQuiz: 'random',
  boCauHoiQuiz: [],
  chiSoCauHoi: 0,
  traLoiQuiz: new Map(), // questionId -> optionId
};

// =========================================================================
// 3. KHỞI TẠO ĐỘNG CƠ 3D & ĐÈN SÁNG CHUẨN PHÒNG THỰC HÀNH
// =========================================================================
const canvas3d = document.getElementById('canvas3d');
const viewportHost = document.getElementById('viewportHost');
const landmarksLayer = document.getElementById('landmarksLayer');
const hoverTooltip = document.getElementById('hoverTooltip');
const ttVi = document.getElementById('ttVi');
const ttLa = document.getElementById('ttLa');
const stageLoader = document.getElementById('stageLoader');
const loaderText = document.getElementById('loaderText');

const renderer = new THREE.WebGLRenderer({
  canvas: canvas3d,
  antialias: true,
  alpha: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(40, 1, 0.02, 100);
camera.position.set(0, 1.0, 2.8);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.rotateSpeed = 0.78;
controls.zoomSpeed = 0.9;
controls.panSpeed = 0.75;
controls.minDistance = 0.2;
controls.maxDistance = 12;

// Hệ thống đèn 3 điểm giúp rõ thớ cơ và gờ xương
const hemiLight = new THREE.HemisphereLight(0xf6f9ff, 0x7b8896, 1.15);
scene.add(hemiLight);

const keyLight = new THREE.DirectionalLight(0xffffff, 1.45);
keyLight.position.set(3.2, 4.5, 4.0);
scene.add(keyLight);

const fillLight = new THREE.DirectionalLight(0xd9f2ec, 0.75);
fillLight.position.set(-3.5, 2.2, 2.5);
scene.add(fillLight);

const rimLight = new THREE.DirectionalLight(0xeef4ff, 0.85);
rimLight.position.set(0, 3.0, -4.5);
scene.add(rimLight);

// Bộ nạp mô hình GLB + giải nén Draco hoàn toàn cục bộ
const dracoLoader = new DRACOLoader();
dracoLoader.setDecoderPath('./assets/draco/');
const gltfLoader = new GLTFLoader();
gltfLoader.setDRACOLoader(dracoLoader);

let nhomGoc3D = null;
let mixer = null;
const dongHo = new THREE.Clock();
const tiaChon = new THREE.Raycaster();
const toaDoChuot = new THREE.Vector2();
const boNhoVatLieuGoc = new WeakMap();
const boNhoGLB = new Map();

// Vật liệu làm nổi bật khi chọn cấu trúc (màu vàng hổ phách nổi rõ)
const vatLieuChon = new THREE.MeshStandardMaterial({
  color: 0xf59e0b,
  emissive: 0x78350f,
  emissiveIntensity: 0.35,
  roughness: 0.38,
  metalness: 0.05,
});

const vatLieuDiChuot = new THREE.MeshStandardMaterial({
  color: 0x10b894,
  emissive: 0x065f46,
  emissiveIntensity: 0.25,
  roughness: 0.42,
  metalness: 0.05,
});

let luoiDangDiChuot = null;
let danhSachGhimDOM = [];
let cameraGocPos = new THREE.Vector3(0, 1, 2.8);
let cameraGocTarget = new THREE.Vector3(0, 0.9, 0);

function capNhatKichThuocKhung3D() {
  const rect = viewportHost.getBoundingClientRect();
  const w = Math.max(rect.width, 1);
  const h = Math.max(rect.height, 1);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h, false);
}

let resizeRaf = 0;
const resizeObserver = new ResizeObserver(() => {
  if (resizeRaf) cancelAnimationFrame(resizeRaf);
  resizeRaf = requestAnimationFrame(capNhatKichThuocKhung3D);
});
resizeObserver.observe(viewportHost);

// =========================================================================
// 4. VÒNG LẶP KẾT XUẤT 3D & CHIẾU ĐIỂM MỐC LÊN MÀN HÌNH
// =========================================================================
const vecTam = new THREE.Vector3();

function capNhatViTriDiemMoc() {
  if (!danhSachGhimDOM.length || !nhomGoc3D) return;
  const w = viewportHost.clientWidth;
  const h = viewportHost.clientHeight;
  const hien = trangThai.hienDiemMoc && trangThai.cheDo === 'bone-landmarks';
  landmarksLayer.style.display = hien ? 'block' : 'none';
  if (!hien) return;

  for (const item of danhSachGhimDOM) {
    vecTam.copy(item.worldPos);
    vecTam.project(camera);
    const trongKhung = vecTam.z >= -1 && vecTam.z <= 1;
    if (!trongKhung) {
      item.el.style.display = 'none';
      continue;
    }
    const x = (vecTam.x * 0.5 + 0.5) * w;
    const y = (-vecTam.y * 0.5 + 0.5) * h;
    item.el.style.display = 'grid';
    item.el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
  }
}

const studioViewEl = document.getElementById('view-studio');
function vongLapKetXuat() {
  requestAnimationFrame(vongLapKetXuat);
  if (!studioViewEl.classList.contains('active')) return;
  const delta = Math.min(dongHo.getDelta(), 0.05);
  if (mixer && trangThai.dangPhatHoatHoa) {
    mixer.update(delta * trangThai.tocDoHoatHoa);
  }
  controls.update();
  renderer.render(scene, camera);
  capNhatViTriDiemMoc();
}
vongLapKetXuat();

// =========================================================================
// 5. TẢI VÀ HIỂN THỊ MÔ HÌNH 3D (.GLB)
// =========================================================================
function xoaCanhCu() {
  if (nhomGoc3D) {
    scene.remove(nhomGoc3D);
    nhomGoc3D = null;
  }
  if (mixer) {
    mixer.stopAllAction();
    mixer = null;
  }
  trangThai.danhSachLuoi = [];
  trangThai.luoiDangChon = null;
  luoiDangDiChuot = null;
  landmarksLayer.innerHTML = '';
  danhSachGhimDOM = [];
}

function datGocNhinVuaKhung(object3D) {
  const box = new THREE.Box3().setFromObject(object3D);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z, 0.2);

  const fovRad = THREE.MathUtils.degToRad(camera.fov);
  let dist = (maxDim / 2) / Math.tan(fovRad / 2);
  dist *= 1.48;

  cameraGocTarget.copy(center);
  cameraGocPos.set(center.x, center.y + maxDim * 0.06, center.z + dist);
  trangThai.khoangCachGoc = dist;

  camera.position.copy(cameraGocPos);
  controls.target.copy(cameraGocTarget);
  controls.minDistance = Math.max(0.08, maxDim * 0.35);
  controls.maxDistance = Math.max(4, maxDim * 5.0);
  controls.update();

  const zoomSlider = document.getElementById('zoomSlider');
  const zoomValue = document.getElementById('zoomValue');
  zoomSlider.value = '100';
  zoomValue.textContent = '100%';
}

function taiGLB(duongDan, thongBao) {
  stageLoader.classList.remove('hidden');
  loaderText.textContent = thongBao || 'Đang tải mô hình 3D...';

  return new Promise((resolve, reject) => {
    if (boNhoGLB.has(duongDan)) {
      const cached = boNhoGLB.get(duongDan);
      stageLoader.classList.add('hidden');
      resolve({ scene: cached.scene.clone(true), animations: cached.animations });
      return;
    }
    gltfLoader.load(
      './' + duongDan.replace(/^\//, ''),
      (gltf) => {
        boNhoGLB.set(duongDan, gltf);
        stageLoader.classList.add('hidden');
        resolve({ scene: gltf.scene.clone(true), animations: gltf.animations || [] });
      },
      (xhr) => {
        if (xhr.total > 0) {
          const pct = Math.min(99, Math.round((xhr.loaded / xhr.total) * 100));
          loaderText.textContent = `Đang nạp mô hình 3D (${pct}%)...`;
        }
      },
      (err) => {
        loaderText.textContent = 'Không thể tải mô hình 3D. Vui lòng thử lại.';
        reject(err);
      }
    );
  });
}

function ganVatLieuVaLapChiMuc(root) {
  trangThai.danhSachLuoi = [];
  root.traverse((node) => {
    if (!node.isMesh) return;
    // Nhân bản vật liệu để tô màu/trong suốt độc lập cho từng cấu trúc
    if (Array.isArray(node.material)) {
      node.material = node.material.map((m) => m.clone());
    } else if (node.material) {
      node.material = node.material.clone();
    }
    boNhoVatLieuGoc.set(node, node.material);

    // Dò tên cấu trúc theo tên lưới hoặc nút cha gần nhất
    const khoa = timKhoaTuDienChoLuoi(node);
    node.userData.khoaCauTruc = khoa;
    trangThai.danhSachLuoi.push(node);
  });
}

function timKhoaTuDienChoLuoi(node) {
  let curr = node;
  while (curr) {
    if (curr.name) {
      const clean = chuanHoaTenLuoi(curr.name);
      if (trangThai.tuDienNhan.has(clean)) return clean;
      // Thử bỏ hậu tố _1, .001, _L, _R
      const stripped = chuanHoaTenLuoi(curr.name.replace(/(\.\d+|_\d+|_[lr])$/i, ''));
      if (trangThai.tuDienNhan.has(stripped)) return stripped;
    }
    curr = curr.parent;
  }
  return chuanHoaTenLuoi(node.name || 'khong_ten');
}

function apDungTrangThaiHienThi3D() {
  for (const mesh of trangThai.danhSachLuoi) {
    const key = mesh.userData.khoaCauTruc;
    const info = trangThai.tuDienNhan.get(key);
    const biAn = trangThai.luoiAn.has(key) || (info && trangThai.nhomAn.has(info.groupId));
    mesh.visible = !biAn;
    if (biAn) continue;

    if (trangThai.luoiDangChon && key === trangThai.luoiDangChon) {
      mesh.material = vatLieuChon;
      continue;
    }
    if (luoiDangDiChuot && mesh === luoiDangDiChuot) {
      mesh.material = vatLieuDiChuot;
      continue;
    }

    const goc = boNhoVatLieuGoc.get(mesh);
    if (goc) {
      mesh.material = goc;
      const mats = Array.isArray(goc) ? goc : [goc];
      for (const m of mats) {
        if (trangThai.cheDoLopSau && trangThai.luoiDangChon) {
          m.transparent = true;
          m.opacity = 0.22;
          m.depthWrite = false;
        } else if (trangThai.cheDoLopSau) {
          m.transparent = true;
          m.opacity = 0.42;
          m.depthWrite = false;
        } else {
          m.transparent = false;
          m.opacity = 1.0;
          m.depthWrite = true;
        }
        m.needsUpdate = true;
      }
    }
  }
}

// =========================================================================
// 6. TƯƠNG TÁC CHỌN & DI CHUỘT TRÊN MÔ HÌNH 3D
// =========================================================================
let viTriBamXuong = { x: 0, y: 0 };

canvas3d.addEventListener('pointerdown', (e) => {
  viTriBamXuong = { x: e.clientX, y: e.clientY };
});

canvas3d.addEventListener('pointermove', (e) => {
  if (!trangThai.danhSachLuoi.length) return;
  if (trangThai.cheDo !== 'muscular-whole' && trangThai.cheDo !== 'skeletal-whole') {
    hoverTooltip.classList.add('hidden');
    return;
  }
  const rect = canvas3d.getBoundingClientRect();
  toaDoChuot.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  toaDoChuot.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

  tiaChon.setFromCamera(toaDoChuot, camera);
  const hits = tiaChon.intersectObjects(trangThai.danhSachLuoi.filter((m) => m.visible), false);

  if (hits.length > 0) {
    const hitMesh = hits[0].object;
    const key = hitMesh.userData.khoaCauTruc;
    const info = trangThai.tuDienNhan.get(key);
    if (luoiDangDiChuot !== hitMesh) {
      luoiDangDiChuot = hitMesh;
      apDungTrangThaiHienThi3D();
    }
    canvas3d.style.cursor = 'pointer';
    if (info) {
      ttVi.textContent = info.name;
      ttLa.textContent = info.latinName || info.groupName;
      hoverTooltip.classList.remove('hidden');
    } else {
      hoverTooltip.classList.add('hidden');
    }
  } else {
    if (luoiDangDiChuot) {
      luoiDangDiChuot = null;
      apDungTrangThaiHienThi3D();
    }
    canvas3d.style.cursor = 'grab';
    hoverTooltip.classList.add('hidden');
  }
});

canvas3d.addEventListener('pointerup', (e) => {
  const dx = Math.abs(e.clientX - viTriBamXuong.x);
  const dy = Math.abs(e.clientY - viTriBamXuong.y);
  if (dx > 5 || dy > 5) return; // Đang xoay góc nhìn, không phải bấm chọn

  if (trangThai.cheDo !== 'muscular-whole' && trangThai.cheDo !== 'skeletal-whole') return;
  const rect = canvas3d.getBoundingClientRect();
  toaDoChuot.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  toaDoChuot.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

  tiaChon.setFromCamera(toaDoChuot, camera);
  const hits = tiaChon.intersectObjects(trangThai.danhSachLuoi.filter((m) => m.visible), false);
  if (hits.length > 0) {
    const key = hits[0].object.userData.khoaCauTruc;
    chonCauTrucToanThan(key, true);
  }
});

function chonCauTrucToanThan(khoa, tuDongMoNhom = false) {
  trangThai.luoiDangChon = khoa;
  apDungTrangThaiHienThi3D();
  const info = trangThai.tuDienNhan.get(khoa);

  // Đánh dấu mục đang chọn ở cột trái
  document.querySelectorAll('.struct-item').forEach((el) => {
    const match = el.dataset.key === khoa;
    el.classList.toggle('selected', match);
    if (match && tuDongMoNhom) {
      const grp = el.closest('.struct-group');
      if (grp) grp.classList.add('open');
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  });

  // Cập nhật cột thông tin bên phải
  if (info) {
    const chiTietKhop = timMoHinhChiTietTuongUng(info.name);
    const nutMoChiTiet = chiTietKhop
      ? `<button class="koh-primary-btn" id="btnJumpDetail">
           <span class="material-symbols-outlined">open_in_new</span>
           Mở mô hình chi tiết &amp; Nguyên ủy / Bám tận
         </button>`
      : '';

    hienThiBangThongTin(`
      <div class="insp-card">
        <span class="insp-label">${thoatHTML(info.groupName)}</span>
        <h3 class="insp-title">${thoatHTML(info.name)}</h3>
        <div class="insp-latin">${thoatHTML(info.latinName || 'Chưa có danh pháp Latinh')}</div>
      </div>
      <div class="insp-card-inset">
        <div class="insp-label">Thao tác nhanh trên cấu trúc</div>
        <p class="insp-body" style="margin-top:6px;">
          Cấu trúc đang được làm nổi bật màu vàng hổ phách trên mô hình 3D. Bật nút <strong>Lớp sâu</strong> ở thanh công cụ dưới cùng để làm mờ các lớp cơ bao quanh.
        </p>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button class="koh-ctrl-btn" id="btnHideSelected" style="flex:1;justify-content:center;">
          <span class="material-symbols-outlined">visibility_off</span> Ẩn cấu trúc này
        </button>
        <button class="koh-ctrl-btn" id="btnClearSelection" style="flex:1;justify-content:center;">
          <span class="material-symbols-outlined">deselect</span> Bỏ chọn
        </button>
      </div>
      ${nutMoChiTiet}
    `);

    document.getElementById('btnHideSelected')?.addEventListener('click', () => {
      trangThai.luoiAn.add(khoa);
      trangThai.luoiDangChon = null;
      apDungTrangThaiHienThi3D();
      veDanhSachCotTrai();
    });
    document.getElementById('btnClearSelection')?.addEventListener('click', () => {
      trangThai.luoiDangChon = null;
      apDungTrangThaiHienThi3D();
      document.querySelectorAll('.struct-item.selected').forEach((e) => e.classList.remove('selected'));
    });
    document.getElementById('btnJumpDetail')?.addEventListener('click', () => {
      if (chiTietKhop.type === 'muscle') {
        chuyenCheDo3D('muscle-detail', chiTietKhop.id);
      } else if (chiTietKhop.type === 'bone') {
        chuyenCheDo3D('bone-landmarks', chiTietKhop.id);
      }
    });
  }
}

function timMoHinhChiTietTuongUng(tenTiengViet) {
  if (!trangThai.danhMuc) return null;
  const q = chuanHoaTiengViet(tenTiengViet);
  for (const m of trangThai.danhMuc.muscles) {
    if (chuanHoaTiengViet(m.name) === q) return m;
  }
  for (const b of trangThai.danhMuc.bones) {
    if (chuanHoaTiengViet(b.name) === q) return b;
  }
  return null;
}

// =========================================================================
// 7. CHUYỂN CHẾ ĐỘ 3D & VẼ DANH SÁCH CỘT TRÁI + BẢNG THÔNG TIN CỘT PHẢI
// =========================================================================
function capNhatNutDieuKhienTheoCheDo() {
  const btnPins = document.getElementById('btnTogglePins');
  const btnPlay = document.getElementById('btnPlayPause');
  const selSpeed = document.getElementById('animSpeedSelect');
  const wholeActions = document.getElementById('wholeBodyActions');

  btnPins.classList.toggle('hidden', trangThai.cheDo !== 'bone-landmarks');
  btnPlay.classList.toggle('hidden', trangThai.cheDo !== 'movements');
  selSpeed.classList.toggle('hidden', trangThai.cheDo !== 'movements');
  wholeActions.classList.toggle(
    'hidden',
    trangThai.cheDo !== 'muscular-whole' && trangThai.cheDo !== 'skeletal-whole'
  );
}

async function chuyenCheDo3D(cheDoMoi, idMucChon = null) {
  trangThai.cheDo = cheDoMoi;
  trangThai.nhomAn.clear();
  trangThai.luoiAn.clear();
  trangThai.luoiDangChon = null;
  trangThai.diemMocDangChon = null;

  document.querySelectorAll('.seg-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.mode === cheDoMoi);
  });
  document.getElementById('studioSearch').value = '';
  document.getElementById('clearStudioSearch').classList.add('hidden');
  capNhatNutDieuKhienTheoCheDo();

  if (cheDoMoi === 'muscular-whole') {
    await napToanThan(trangThai.duLieuCoToanThan, 'HỆ CƠ TOÀN THÂN');
  } else if (cheDoMoi === 'skeletal-whole') {
    await napToanThan(trangThai.duLieuXuongToanThan, 'HỆ XƯƠNG TOÀN THÂN');
  } else if (cheDoMoi === 'muscle-detail') {
    const muc =
      trangThai.danhMuc.muscles.find((m) => m.id === idMucChon) ||
      trangThai.danhMuc.muscles[0];
    veDanhSachCotTrai();
    if (muc) await napCoChiTiet(muc);
  } else if (cheDoMoi === 'bone-landmarks') {
    const muc =
      trangThai.danhMuc.bones.find((b) => b.id === idMucChon) ||
      trangThai.danhMuc.bones.find((b) => b.id === 'scapula') ||
      trangThai.danhMuc.bones[0];
    veDanhSachCotTrai();
    if (muc) await napXuongDiemMoc(muc);
  } else if (cheDoMoi === 'movements') {
    const muc =
      trangThai.danhMuc.movements.find((m) => m.id === idMucChon) ||
      trangThai.danhMuc.movements[0];
    veDanhSachCotTrai();
    if (muc) await napChuyenDong(muc);
  }
}

async function napToanThan(duLieu, nhanBadge) {
  trangThai.moHinhHienTai = duLieu;
  trangThai.nhomHienTai = duLieu.groups;
  trangThai.tuDienNhan.clear();

  for (const grp of duLieu.groups) {
    for (const [keyGoc, val] of Object.entries(grp.bones || {})) {
      trangThai.tuDienNhan.set(chuanHoaTenLuoi(keyGoc), {
        keyGoc,
        name: val.name,
        latinName: val.latinName || '',
        groupId: grp.id,
        groupName: grp.name,
      });
    }
  }

  document.getElementById('stageCategoryBadge').textContent = nhanBadge;
  document.getElementById('stageModelTitle').textContent = duLieu.modelName;
  document.getElementById('stageModelLatin').textContent = `${duLieu.totalStructures} cấu trúc · ${duLieu.groups.length} nhóm`;
  veDanhSachCotTrai();

  hienThiBangThongTin(`
    <div class="insp-card">
      <span class="insp-label">${thoatHTML(nhanBadge)}</span>
      <h3 class="insp-title">${thoatHTML(duLieu.modelName)}</h3>
      <p class="insp-body">Gồm <strong>${duLieu.totalStructures} cấu trúc giải phẫu</strong> chia thành <strong>${duLieu.groups.length} nhóm</strong>. Chạm hoặc bấm trực tiếp lên bất kỳ vùng cơ/xương nào trên mô hình 3D để xem tên tiếng Việt và danh pháp Latinh.</p>
    </div>
    <div class="insp-card-inset">
      <div class="insp-label">Mẹo thao tác nhanh</div>
      <p class="insp-body" style="margin-top:6px;">
        • <strong>Kéo 1 ngón / chuột trái:</strong> Xoay mô hình 360°.<br/>
        • <strong>Cuộn / chụm 2 ngón:</strong> Phóng to, thu nhỏ.<br/>
        • <strong>Biểu tượng con mắt:</strong> Bóc tách từng lớp cơ nông để quan sát lớp cơ sâu hoặc xương bên dưới.
      </p>
    </div>
  `);

  xoaCanhCu();
  const { scene: loadedScene } = await taiGLB(duLieu.modelUrl, `Đang nạp ${duLieu.modelName}...`);
  nhomGoc3D = loadedScene;
  scene.add(nhomGoc3D);
  ganVatLieuVaLapChiMuc(nhomGoc3D);
  datGocNhinVuaKhung(nhomGoc3D);
  apDungTrangThaiHienThi3D();
}

async function napCoChiTiet(muc) {
  trangThai.moHinhHienTai = muc;
  document.getElementById('stageCategoryBadge').textContent = `HỆ CƠ · ${muc.region.toUpperCase()}`;
  document.getElementById('stageModelTitle').textContent = muc.name;
  document.getElementById('stageModelLatin').textContent = muc.latinName || '';

  document.querySelectorAll('.model-list-card').forEach((c) => {
    c.classList.toggle('selected', c.dataset.id === muc.id);
  });

  hienThiBangThongTin(`
    <div class="insp-card">
      <span class="insp-label">${thoatHTML(muc.region)}</span>
      <h3 class="insp-title">${thoatHTML(muc.name)}</h3>
      <div class="insp-latin">${thoatHTML(muc.latinName || '')}</div>
    </div>
    <div class="insp-card">
      <div class="insp-label">Nguyên ủy (Origin)</div>
      <p class="insp-body">${thoatHTML(muc.origin)}</p>
    </div>
    <div class="insp-card">
      <div class="insp-label">Bám tận (Insertion)</div>
      <p class="insp-body">${thoatHTML(muc.insertion)}</p>
    </div>
    <div class="insp-card">
      <div class="insp-label">Chức năng vận động</div>
      <p class="insp-body">${thoatHTML(muc.function)}</p>
    </div>
    <div class="insp-card">
      <div class="insp-label">Thần kinh chi phối</div>
      <p class="insp-body">${thoatHTML(muc.innervation)}</p>
    </div>
  `);

  xoaCanhCu();
  const { scene: loadedScene } = await taiGLB(muc.modelUrl, `Đang nạp ${muc.name}...`);
  nhomGoc3D = loadedScene;
  scene.add(nhomGoc3D);
  ganVatLieuVaLapChiMuc(nhomGoc3D);
  datGocNhinVuaKhung(nhomGoc3D);
}

async function napXuongDiemMoc(muc) {
  trangThai.moHinhHienTai = muc;
  trangThai.diemMocDangChon = null;
  document.getElementById('stageCategoryBadge').textContent = `ĐIỂM MỐC XƯƠNG · ${muc.region.toUpperCase()}`;
  document.getElementById('stageModelTitle').textContent = muc.name;
  document.getElementById('stageModelLatin').textContent = `${muc.landmarks.length} điểm mốc giải phẫu 3D`;

  document.querySelectorAll('.model-list-card').forEach((c) => {
    c.classList.toggle('selected', c.dataset.id === muc.id);
  });

  xoaCanhCu();
  const { scene: loadedScene } = await taiGLB(muc.modelUrl, `Đang nạp ${muc.name}...`);
  nhomGoc3D = loadedScene;
  scene.add(nhomGoc3D);
  ganVatLieuVaLapChiMuc(nhomGoc3D);
  datGocNhinVuaKhung(nhomGoc3D);

  // Dựng các ghim điểm mốc 3D theo đúng toạ độ [x, y, z] thực tế
  landmarksLayer.innerHTML = '';
  danhSachGhimDOM = [];
  muc.landmarks.forEach((lm, idx) => {
    if (!Array.isArray(lm.position) || lm.position.length < 3) return;
    const btn = document.createElement('button');
    btn.className = 'landmark-pin';
    btn.textContent = String(idx + 1);
    btn.title = `${idx + 1}. ${lm.name}`;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      chonDiemMoc(muc, lm, idx);
    });
    landmarksLayer.appendChild(btn);
    danhSachGhimDOM.push({
      id: lm.id,
      el: btn,
      worldPos: new THREE.Vector3(lm.position[0], lm.position[1], lm.position[2]),
    });
  });

  veBangThongTinXuong(muc, null);
}

function chonDiemMoc(muc, lm, idx) {
  trangThai.diemMocDangChon = lm.id;
  danhSachGhimDOM.forEach((item) => {
    item.el.classList.toggle('active', item.id === lm.id);
  });
  veBangThongTinXuong(muc, { ...lm, index: idx + 1 });
  // Mở ngăn kéo thông tin trên màn hình nhỏ
  if (window.innerWidth <= 1180) {
    moNganKeo('right');
  }
}

function veBangThongTinXuong(muc, lmDangChon) {
  const theChon = lmDangChon
    ? `
      <div class="insp-card" style="box-shadow: inset 0 0 0 2px var(--gold), var(--raised);">
        <span class="insp-label" style="color:var(--gold);">ĐIỂM MỐC #${lmDangChon.index}</span>
        <h3 class="insp-title">${thoatHTML(lmDangChon.name)}</h3>
        <div class="insp-latin">${thoatHTML(lmDangChon.latinName || '')}</div>
        <p class="insp-body" style="margin-top:6px;">${thoatHTML(lmDangChon.description || 'Chưa có mô tả chi tiết.')}</p>
      </div>`
    : `
      <div class="insp-card-inset">
        <div class="insp-label">Hướng dẫn khám điểm mốc 3D</div>
        <p class="insp-body" style="margin-top:6px;">Bấm vào các nút số trực tiếp trên xương 3D hoặc chọn từ danh sách bên dưới để xem tên tiếng Việt, danh pháp Latinh và mô tả giải phẫu.</p>
      </div>`;

  const dsMoc = muc.landmarks
    .map(
      (lm, i) => `
      <button class="model-list-card ${lmDangChon && lmDangChon.id === lm.id ? 'selected' : ''}" data-lmid="${thoatHTML(lm.id)}">
        <div class="mlc-top">
          <span class="mlc-name">${i + 1}. ${thoatHTML(lm.name)}</span>
        </div>
        <div class="mlc-sub" style="font-style:italic;">${thoatHTML(lm.latinName || '')}</div>
      </button>`
    )
    .join('');

  hienThiBangThongTin(`
    <div class="insp-card">
      <span class="insp-label">${thoatHTML(muc.region)}</span>
      <h3 class="insp-title">${thoatHTML(muc.name)}</h3>
      <div class="insp-latin">${muc.landmarks.length} điểm mốc giải phẫu</div>
    </div>
    ${theChon}
    <div class="insp-label" style="margin-top:4px;">Danh sách điểm mốc (${muc.landmarks.length})</div>
    ${dsMoc}
  `);

  document.querySelectorAll('#inspectorContent [data-lmid]').forEach((btn, idx) => {
    btn.addEventListener('click', () => chonDiemMoc(muc, muc.landmarks[idx], idx));
  });
}

async function napChuyenDong(muc) {
  trangThai.moHinhHienTai = muc;
  trangThai.dangPhatHoatHoa = true;
  document.getElementById('playPauseIcon').textContent = 'pause';
  document.getElementById('playPauseLbl').textContent = 'Tạm dừng';

  document.getElementById('stageCategoryBadge').textContent = `CHUYỂN ĐỘNG 3D · ${muc.region.toUpperCase()}`;
  document.getElementById('stageModelTitle').textContent = muc.name;
  document.getElementById('stageModelLatin').textContent = 'Mô phỏng vận động học theo thời gian thực';

  document.querySelectorAll('.model-list-card').forEach((c) => {
    c.classList.toggle('selected', c.dataset.id === muc.id);
  });

  const theCo = (muc.muscles || []).length
    ? `<div class="insp-tag-list">${muc.muscles.map((m) => `<span class="insp-tag">${thoatHTML(m)}</span>`).join('')}</div>`
    : '<p class="insp-body">Chưa có danh sách cơ tham gia.</p>';

  hienThiBangThongTin(`
    <div class="insp-card">
      <span class="insp-label">${thoatHTML(muc.region)}</span>
      <h3 class="insp-title">${thoatHTML(muc.name)}</h3>
      <p class="insp-body">${thoatHTML(muc.description || 'Mô hình hoạt hoạ 3D mô phỏng biên độ chuyển động khớp sinh lý.')}</p>
    </div>
    <div class="insp-card">
      <div class="insp-label">Nhóm cơ tham gia chuyển động</div>
      ${theCo}
    </div>
    <div class="insp-card-inset">
      <div class="insp-label">Điều khiển hoạt hoạ</div>
      <p class="insp-body" style="margin-top:6px;">Dùng nút <strong>Tạm dừng / Phát</strong> và bộ chọn tốc độ <strong>0.25x – 2.0x</strong> ở thanh điều khiển phía dưới để quan sát kỹ từng pha co cơ.</p>
    </div>
  `);

  xoaCanhCu();
  const { scene: loadedScene, animations } = await taiGLB(muc.modelUrl, `Đang nạp hoạt hoạ ${muc.name}...`);
  nhomGoc3D = loadedScene;
  scene.add(nhomGoc3D);
  ganVatLieuVaLapChiMuc(nhomGoc3D);
  datGocNhinVuaKhung(nhomGoc3D);

  if (animations && animations.length > 0) {
    mixer = new THREE.AnimationMixer(nhomGoc3D);
    animations.forEach((clip) => {
      const action = mixer.clipAction(clip);
      action.play();
    });
  }
}

function hienThiBangThongTin(html) {
  document.getElementById('inspectorContent').innerHTML = html;
}

// =========================================================================
// 8. VẼ DANH SÁCH CỘT TRÁI (CÓ TÌM KIẾM CHUẨN HOÁ Đ/đ -> d)
// =========================================================================
function veDanhSachCotTrai() {
  const railList = document.getElementById('railList');
  const railMeta = document.getElementById('railMeta');
  const tuKhoa = chuanHoaTiengViet(document.getElementById('studioSearch').value);

  if (trangThai.cheDo === 'muscular-whole' || trangThai.cheDo === 'skeletal-whole') {
    const duLieu = trangThai.cheDo === 'muscular-whole'
      ? trangThai.duLieuCoToanThan
      : trangThai.duLieuXuongToanThan;
    if (!duLieu) return;

    let tongKhop = 0;
    const htmlNhom = duLieu.groups
      .map((grp, idx) => {
        const entries = Object.entries(grp.bones || {}).filter(([k, v]) => {
          if (!tuKhoa) return true;
          return (
            chuanHoaTiengViet(v.name).includes(tuKhoa) ||
            chuanHoaTiengViet(v.latinName || '').includes(tuKhoa) ||
            chuanHoaTiengViet(grp.name).includes(tuKhoa)
          );
        });
        if (entries.length === 0) return '';
        tongKhop += entries.length;
        const anNhom = trangThai.nhomAn.has(grp.id);
        const moSan = Boolean(tuKhoa) || idx === 0;

        const htmlMuc = entries
          .map(([k, v]) => {
            const key = chuanHoaTenLuoi(k);
            const anLuoi = trangThai.luoiAn.has(key);
            const dangChon = trangThai.luoiDangChon === key;
            return `
              <div class="struct-item ${dangChon ? 'selected' : ''}" data-key="${key}">
                <div class="struct-item-text">
                  <div class="struct-vi">${thoatHTML(v.name)}</div>
                  <div class="struct-la">${thoatHTML(v.latinName || '')}</div>
                </div>
                <button class="eye-btn ${anLuoi ? 'is-hidden' : ''}" data-eye-item="${key}" title="Ẩn hoặc hiện cấu trúc">
                  <span class="material-symbols-outlined">${anLuoi ? 'visibility_off' : 'visibility'}</span>
                </button>
              </div>`;
          })
          .join('');

        return `
          <div class="struct-group ${moSan ? 'open' : ''}" data-gid="${thoatHTML(grp.id)}">
            <div class="struct-group-head">
              <div class="struct-group-left">
                <span class="material-symbols-outlined group-chevron">chevron_right</span>
                <span class="group-name">${thoatHTML(grp.name)}</span>
                <span class="group-count mono-num">${entries.length}</span>
              </div>
              <button class="eye-btn ${anNhom ? 'is-hidden' : ''}" data-eye-group="${thoatHTML(grp.id)}" title="Ẩn hoặc hiện cả nhóm">
                <span class="material-symbols-outlined">${anNhom ? 'visibility_off' : 'visibility'}</span>
              </button>
            </div>
            <div class="struct-items">${htmlMuc}</div>
          </div>`;
      })
      .join('');

    railMeta.textContent = `${tongKhop} / ${duLieu.totalStructures} cấu trúc`;
    railList.innerHTML = htmlNhom || '<div class="insp-card-inset">Không tìm thấy cấu trúc phù hợp.</div>';

    // Gắn sự kiện mở/đóng nhóm & ẩn/hiện mắt
    railList.querySelectorAll('.struct-group-head').forEach((head) => {
      head.addEventListener('click', (e) => {
        if (e.target.closest('.eye-btn')) return;
        head.closest('.struct-group').classList.toggle('open');
      });
    });

    railList.querySelectorAll('[data-eye-group]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const gid = btn.dataset.eyeGroup;
        if (trangThai.nhomAn.has(gid)) trangThai.nhomAn.delete(gid);
        else trangThai.nhomAn.add(gid);
        apDungTrangThaiHienThi3D();
        veDanhSachCotTrai();
      });
    });

    railList.querySelectorAll('[data-eye-item]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const key = btn.dataset.eyeItem;
        if (trangThai.luoiAn.has(key)) trangThai.luoiAn.delete(key);
        else trangThai.luoiAn.add(key);
        apDungTrangThaiHienThi3D();
        veDanhSachCotTrai();
      });
    });

    railList.querySelectorAll('.struct-item').forEach((item) => {
      item.addEventListener('click', (e) => {
        if (e.target.closest('.eye-btn')) return;
        chonCauTrucToanThan(item.dataset.key, false);
        if (window.innerWidth <= 860) dongTatCaNganKeo();
      });
    });
    return;
  }

  // Các chế độ mô hình đơn lẻ (Cơ lẻ / Điểm mốc xương / Chuyển động)
  let danhSach = [];
  if (trangThai.cheDo === 'muscle-detail') danhSach = trangThai.danhMuc.muscles;
  else if (trangThai.cheDo === 'bone-landmarks') danhSach = trangThai.danhMuc.bones;
  else if (trangThai.cheDo === 'movements') danhSach = trangThai.danhMuc.movements;

  const daLoc = danhSach.filter((item) => {
    if (!tuKhoa) return true;
    return (
      chuanHoaTiengViet(item.name).includes(tuKhoa) ||
      chuanHoaTiengViet(item.latinName || '').includes(tuKhoa) ||
      chuanHoaTiengViet(item.region || '').includes(tuKhoa)
    );
  });

  railMeta.textContent = `${daLoc.length} mô hình 3D`;
  railList.innerHTML = daLoc
    .map((item) => {
      const dangChon = trangThai.moHinhHienTai && trangThai.moHinhHienTai.id === item.id;
      const phu =
        item.type === 'bone'
          ? `${item.region} · ${item.landmarks.length} điểm mốc 3D`
          : item.type === 'movement'
          ? `${item.region} · Hoạt hoạ 3D`
          : `${item.region} · ${item.latinName || ''}`;
      return `
        <button class="model-list-card ${dangChon ? 'selected' : ''}" data-id="${thoatHTML(item.id)}">
          <div class="mlc-top">
            <span class="mlc-name">${thoatHTML(item.name)}</span>
          </div>
          <div class="mlc-sub">${thoatHTML(phu)}</div>
        </button>`;
    })
    .join('') || '<div class="insp-card-inset">Không tìm thấy mô hình phù hợp.</div>';

  railList.querySelectorAll('.model-list-card').forEach((card) => {
    card.addEventListener('click', () => {
      const muc = danhSach.find((x) => x.id === card.dataset.id);
      if (!muc) return;
      if (trangThai.cheDo === 'muscle-detail') napCoChiTiet(muc);
      else if (trangThai.cheDo === 'bone-landmarks') napXuongDiemMoc(muc);
      else if (trangThai.cheDo === 'movements') napChuyenDong(muc);
      if (window.innerWidth <= 860) dongTatCaNganKeo();
    });
  });
}

// =========================================================================
// 9. KHUNG THƯ VIỆN 27 MÔ HÌNH 3D
// =========================================================================
let boLocThuVien = 'all';

function veThuVien() {
  if (!trangThai.danhMuc) return;
  const q = chuanHoaTiengViet(document.getElementById('libSearch').value);

  const tatCa = [
    {
      id: 'muscular-whole',
      cat: 'whole',
      badge: 'TOÀN THÂN',
      name: 'Hệ cơ toàn thân (328 cấu trúc)',
      desc: '18 nhóm cơ từ đầu mặt đến bàn chân, bóc tách từng lớp và chọn trực tiếp trên 3D.',
      meta: '328 cấu trúc',
      action: () => moTrongPhong3D('muscular-whole'),
    },
    {
      id: 'skeletal-whole',
      cat: 'whole',
      badge: 'TOÀN THÂN',
      name: 'Hệ xương toàn thân (154 cấu trúc)',
      desc: '11 nhóm xương trụ và chi trên/dưới, tra cứu nhanh danh pháp tiếng Việt – Latinh.',
      meta: '154 cấu trúc',
      action: () => moTrongPhong3D('skeletal-whole'),
    },
    ...trangThai.danhMuc.muscles.map((m) => ({
      id: m.id,
      cat: 'muscle',
      badge: `HỆ CƠ · ${m.region.toUpperCase()}`,
      name: m.name,
      desc: m.function,
      meta: m.latinName || 'Mô hình 3D',
      action: () => moTrongPhong3D('muscle-detail', m.id),
    })),
    ...trangThai.danhMuc.bones.map((b) => ({
      id: b.id,
      cat: 'bone',
      badge: `ĐIỂM MỐC · ${b.region.toUpperCase()}`,
      name: b.name,
      desc: `Gồm ${b.landmarks.length} điểm mốc giải phẫu gắn ghim 3D kèm mô tả chi tiết.`,
      meta: `${b.landmarks.length} điểm mốc`,
      action: () => moTrongPhong3D('bone-landmarks', b.id),
    })),
    ...trangThai.danhMuc.movements.map((mv) => ({
      id: mv.id,
      cat: 'movement',
      badge: `VẬN ĐỘNG · ${mv.region.toUpperCase()}`,
      name: mv.name,
      desc: mv.description || 'Mô phỏng chuyển động khớp 3D theo thời gian thực.',
      meta: 'Hoạt hoạ 3D',
      action: () => moTrongPhong3D('movements', mv.id),
    })),
  ];

  const daLoc = tatCa.filter((item) => {
    if (boLocThuVien !== 'all' && item.cat !== boLocThuVien) return false;
    if (!q) return true;
    return (
      chuanHoaTiengViet(item.name).includes(q) ||
      chuanHoaTiengViet(item.desc).includes(q) ||
      chuanHoaTiengViet(item.badge).includes(q)
    );
  });

  const grid = document.getElementById('libraryGrid');
  grid.innerHTML = daLoc
    .map(
      (item, i) => `
      <article class="lib-card">
        <div>
          <span class="koh-badge">${thoatHTML(item.badge)}</span>
          <h3 class="lib-card-title">${thoatHTML(item.name)}</h3>
          <p class="lib-card-desc">${thoatHTML(item.desc)}</p>
        </div>
        <div class="lib-card-foot">
          <span class="muted-text mono-num">${thoatHTML(item.meta)}</span>
          <button class="koh-primary-btn" data-lib-idx="${i}" style="padding:7px 12px;font-size:11.5px;">
            <span class="material-symbols-outlined" style="font-size:16px;">view_in_ar</span>
            Mở 3D
          </button>
        </div>
      </article>`
    )
    .join('') || '<div class="insp-card-inset">Không tìm thấy mô hình phù hợp.</div>';

  grid.querySelectorAll('[data-lib-idx]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.libIdx);
      daLoc[idx]?.action();
    });
  });
}

function moTrongPhong3D(cheDo, idMuc = null) {
  chuyenKhungChinh('studio');
  chuyenCheDo3D(cheDo, idMuc);
}

// =========================================================================
// 10. KHUNG TRẮC NGHIỆM GIẢI PHẪU CHỨC NĂNG (80 CÂU / 8 VÙNG)
// =========================================================================
function khoiTaoBoChonVungQuiz() {
  const pills = document.getElementById('quizRegionPills');
  const keys = Object.keys(TEN_VUNG_QUIZ);
  pills.innerHTML = keys
    .map((k) => {
      const cnt =
        k === 'random'
          ? Math.min(20, trangThai.nganHangQuiz.length)
          : trangThai.nganHangQuiz.filter((q) => q.region === k).length;
      return `<button class="pill-btn ${trangThai.vungQuiz === k ? 'active' : ''}" data-qreg="${k}">
        ${thoatHTML(TEN_VUNG_QUIZ[k])} (${cnt})
      </button>`;
    })
    .join('');

  pills.querySelectorAll('[data-qreg]').forEach((btn) => {
    btn.addEventListener('click', () => {
      batDauQuiz(btn.dataset.qreg);
    });
  });
}

function batDauQuiz(vung) {
  trangThai.vungQuiz = vung;
  trangThai.traLoiQuiz.clear();
  trangThai.chiSoCauHoi = 0;

  if (vung === 'random') {
    const banSao = [...trangThai.nganHangQuiz];
    for (let i = banSao.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [banSao[i], banSao[j]] = [banSao[j], banSao[i]];
    }
    trangThai.boCauHoiQuiz = banSao.slice(0, 20);
  } else {
    trangThai.boCauHoiQuiz = trangThai.nganHangQuiz.filter((q) => q.region === vung);
  }

  khoiTaoBoChonVungQuiz();
  veCauHoiQuiz();
}

function khoaCauHoiQuiz(q) {
  return `${q.region}:${q.id}`;
}

function capNhatDiemQuiz() {
  let dung = 0;
  let daLam = 0;
  for (const q of trangThai.boCauHoiQuiz) {
    const chon = trangThai.traLoiQuiz.get(khoaCauHoiQuiz(q));
    if (chon) {
      daLam++;
      if (chon === q.correctOptionId) dung++;
    }
  }
  document.getElementById('quizScoreDisplay').textContent = `${dung} / ${daLam}`;
}

function veCauHoiQuiz() {
  capNhatDiemQuiz();
  const stage = document.getElementById('quizStage');
  const bo = trangThai.boCauHoiQuiz;
  if (!bo.length) {
    stage.innerHTML = '<div class="insp-card-inset">Chưa có câu hỏi cho vùng này.</div>';
    return;
  }
  const q = bo[trangThai.chiSoCauHoi];
  const daChon = trangThai.traLoiQuiz.get(khoaCauHoiQuiz(q));

  const stepper = bo
    .map((item, idx) => {
      const ans = trangThai.traLoiQuiz.get(khoaCauHoiQuiz(item));
      let cls = idx === trangThai.chiSoCauHoi ? 'current' : '';
      if (ans) cls += ans === item.correctOptionId ? ' correct' : ' wrong';
      return `<button class="step-dot ${cls}" data-step="${idx}">${idx + 1}</button>`;
    })
    .join('');

  const optionsHTML = q.options
    .map((opt) => {
      let cls = '';
      if (daChon) {
        if (opt.id === q.correctOptionId) cls = 'is-correct';
        else if (opt.id === daChon) cls = 'is-wrong';
      }
      const giaiThich = daChon && opt.explanation
        ? `<div class="opt-exp">${thoatHTML(opt.explanation)}</div>`
        : '';
      return `
        <button class="quiz-opt ${cls}" data-opt="${thoatHTML(opt.id)}" ${daChon ? 'disabled' : ''}>
          <div class="opt-head">
            <span class="opt-letter">${thoatHTML(opt.label)}</span>
            <span>${thoatHTML(opt.text)}</span>
          </div>
          ${giaiThich}
        </button>`;
    })
    .join('');

  stage.innerHTML = `
    <div class="quiz-stepper">${stepper}</div>
    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
      <span class="koh-badge">CÂU ${trangThai.chiSoCauHoi + 1} / ${bo.length} · ${thoatHTML(TEN_VUNG_QUIZ[q.region] || q.region)}</span>
      <button class="koh-chip-btn" id="btnResetQuiz">Làm lại bộ câu hỏi</button>
    </div>
    <div class="quiz-prompt">${thoatHTML(q.prompt)}</div>
    <div class="quiz-options">${optionsHTML}</div>
    <div class="quiz-nav-row">
      <button class="koh-ctrl-btn" id="btnPrevQ" ${trangThai.chiSoCauHoi === 0 ? 'disabled' : ''}>
        <span class="material-symbols-outlined">arrow_back</span> Câu trước
      </button>
      <button class="koh-primary-btn" id="btnNextQ">
        ${trangThai.chiSoCauHoi < bo.length - 1 ? 'Câu tiếp theo' : 'Hoàn thành &amp; Xáo đề mới'}
        <span class="material-symbols-outlined">arrow_forward</span>
      </button>
    </div>
  `;

  stage.querySelectorAll('[data-step]').forEach((btn) => {
    btn.addEventListener('click', () => {
      trangThai.chiSoCauHoi = Number(btn.dataset.step);
      veCauHoiQuiz();
    });
  });

  stage.querySelectorAll('[data-opt]').forEach((btn) => {
    btn.addEventListener('click', () => {
      trangThai.traLoiQuiz.set(khoaCauHoiQuiz(q), btn.dataset.opt);
      veCauHoiQuiz();
    });
  });

  document.getElementById('btnPrevQ')?.addEventListener('click', () => {
    if (trangThai.chiSoCauHoi > 0) {
      trangThai.chiSoCauHoi--;
      veCauHoiQuiz();
    }
  });
  document.getElementById('btnNextQ')?.addEventListener('click', () => {
    if (trangThai.chiSoCauHoi < bo.length - 1) {
      trangThai.chiSoCauHoi++;
      veCauHoiQuiz();
    } else {
      batDauQuiz(trangThai.vungQuiz);
    }
  });
  document.getElementById('btnResetQuiz')?.addEventListener('click', () => {
    batDauQuiz(trangThai.vungQuiz);
  });
}

// =========================================================================
// 11. BẢNG TRA CỨU NHANH NGUYÊN UỶ - BÁM TẬN - CHỨC NĂNG - THẦN KINH
// =========================================================================
function veBangTra() {
  if (!trangThai.danhMuc) return;
  const q = chuanHoaTiengViet(document.getElementById('refSearch').value);
  const ds = trangThai.danhMuc.muscles.filter((m) => {
    if (!q) return true;
    return chuanHoaTiengViet(
      `${m.name} ${m.latinName} ${m.region} ${m.origin} ${m.insertion} ${m.function} ${m.innervation}`
    ).includes(q);
  });

  const tbody = document.getElementById('refTableBody');
  tbody.innerHTML = ds
    .map(
      (m) => `
      <tr>
        <td>
          <strong>${thoatHTML(m.name)}</strong><br/>
          <span class="muted-text" style="font-style:italic;font-size:11px;">${thoatHTML(m.latinName || '')}</span>
        </td>
        <td><span class="koh-badge">${thoatHTML(m.region)}</span></td>
        <td>${thoatHTML(m.origin)}</td>
        <td>${thoatHTML(m.insertion)}</td>
        <td>${thoatHTML(m.function)}</td>
        <td>${thoatHTML(m.innervation)}</td>
        <td>
          <button class="koh-chip-btn" data-ref-open="${thoatHTML(m.id)}">Xem 3D</button>
        </td>
      </tr>`
    )
    .join('') || '<tr><td colspan="7" style="text-align:center;padding:20px;">Không tìm thấy cơ phù hợp.</td></tr>';

  tbody.querySelectorAll('[data-ref-open]').forEach((btn) => {
    btn.addEventListener('click', () => moTrongPhong3D('muscle-detail', btn.dataset.refOpen));
  });
}

// =========================================================================
// 12. ĐIỀU HƯỚNG, GIAO DIỆN SÁNG/TỐI & NGĂN KÉO DI ĐỘNG
// =========================================================================
function chuyenKhungChinh(viewId) {
  document.querySelectorAll('.view-section').forEach((sec) => {
    sec.classList.toggle('active', sec.id === `view-${viewId}`);
  });
  document.querySelectorAll('.koh-nav-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === viewId);
  });
  if (viewId === 'studio') {
    setTimeout(capNhatKichThuocKhung3D, 30);
  }
}

const leftDrawer = document.getElementById('leftDrawer');
const rightDrawer = document.getElementById('rightDrawer');
const drawerBackdrop = document.getElementById('drawerBackdrop');

function moNganKeo(ben) {
  dongTatCaNganKeo();
  if (ben === 'left') leftDrawer.classList.add('open');
  if (ben === 'right') rightDrawer.classList.add('open');
  drawerBackdrop.classList.remove('hidden');
}

function dongTatCaNganKeo() {
  leftDrawer.classList.remove('open');
  rightDrawer.classList.remove('open');
  drawerBackdrop.classList.add('hidden');
}

function apDungChuDe(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem('vltl_theme', theme);
  document.getElementById('themeIcon').textContent = theme === 'dark' ? 'light_mode' : 'dark_mode';
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute('content', theme === 'dark' ? '#252b2e' : '#e0e5ec');
}

function ganSuKienGiaoDien() {
  // Đổi giao diện sáng / tối
  const savedTheme = localStorage.getItem('vltl_theme') || 'light';
  apDungChuDe(savedTheme);
  document.getElementById('themeToggle').addEventListener('click', () => {
    const curr = document.documentElement.getAttribute('data-theme');
    apDungChuDe(curr === 'dark' ? 'light' : 'dark');
  });

  // Điều hướng 4 khung chính
  document.querySelectorAll('.koh-nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => chuyenKhungChinh(btn.dataset.view));
  });
  document.getElementById('brandHome').addEventListener('click', () => chuyenKhungChinh('studio'));

  // Bộ chuyển 5 chế độ 3D
  document.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => chuyenCheDo3D(btn.dataset.mode));
  });

  // Tìm kiếm cột trái
  const studioSearch = document.getElementById('studioSearch');
  const clearBtn = document.getElementById('clearStudioSearch');
  studioSearch.addEventListener('input', () => {
    clearBtn.classList.toggle('hidden', !studioSearch.value);
    veDanhSachCotTrai();
  });
  clearBtn.addEventListener('click', () => {
    studioSearch.value = '';
    clearBtn.classList.add('hidden');
    veDanhSachCotTrai();
  });

  // Nút Hiện hết / Thu gọn nhóm
  document.getElementById('btnShowAll').addEventListener('click', () => {
    trangThai.nhomAn.clear();
    trangThai.luoiAn.clear();
    apDungTrangThaiHienThi3D();
    veDanhSachCotTrai();
  });
  document.getElementById('btnHideAll').addEventListener('click', () => {
    document.querySelectorAll('.struct-group.open').forEach((g) => g.classList.remove('open'));
  });

  // Thanh điều khiển 3D
  document.getElementById('btnResetView').addEventListener('click', () => {
    if (nhomGoc3D) datGocNhinVuaKhung(nhomGoc3D);
  });

  const btnXray = document.getElementById('btnXray');
  btnXray.addEventListener('click', () => {
    trangThai.cheDoLopSau = !trangThai.cheDoLopSau;
    btnXray.classList.toggle('active', trangThai.cheDoLopSau);
    apDungTrangThaiHienThi3D();
  });

  const btnTogglePins = document.getElementById('btnTogglePins');
  btnTogglePins.addEventListener('click', () => {
    trangThai.hienDiemMoc = !trangThai.hienDiemMoc;
    document.getElementById('btnTogglePinsLbl').textContent = trangThai.hienDiemMoc ? 'Ẩn mốc' : 'Hiện mốc';
    btnTogglePins.classList.toggle('active', !trangThai.hienDiemMoc);
  });

  const btnPlayPause = document.getElementById('btnPlayPause');
  btnPlayPause.addEventListener('click', () => {
    trangThai.dangPhatHoatHoa = !trangThai.dangPhatHoatHoa;
    document.getElementById('playPauseIcon').textContent = trangThai.dangPhatHoatHoa ? 'pause' : 'play_arrow';
    document.getElementById('playPauseLbl').textContent = trangThai.dangPhatHoatHoa ? 'Tạm dừng' : 'Phát';
  });

  document.getElementById('animSpeedSelect').addEventListener('change', (e) => {
    trangThai.tocDoHoatHoa = parseFloat(e.target.value) || 1.0;
  });

  // Thanh trượt thu phóng
  const zoomSlider = document.getElementById('zoomSlider');
  const zoomValue = document.getElementById('zoomValue');
  zoomSlider.addEventListener('input', () => {
    const pct = Number(zoomSlider.value);
    zoomValue.textContent = `${pct}%`;
    const dir = camera.position.clone().sub(controls.target).normalize();
    const newDist = trangThai.khoangCachGoc * (100 / pct);
    camera.position.copy(controls.target).addScaledVector(dir, newDist);
    controls.update();
  });

  // Ngăn kéo di động / máy tính bảng
  document.getElementById('openLeftDrawer').addEventListener('click', () => moNganKeo('left'));
  document.getElementById('openRightDrawer').addEventListener('click', () => moNganKeo('right'));
  document.getElementById('closeLeftDrawer').addEventListener('click', dongTatCaNganKeo);
  document.getElementById('closeRightDrawer').addEventListener('click', dongTatCaNganKeo);
  drawerBackdrop.addEventListener('click', dongTatCaNganKeo);

  // Giữ nguyên cơ chế cuộn, hiện thanh cuộn khi đang cuộn và tự ẩn sau đúng 1 giây
  document.querySelectorAll('.rail-scroll, .inspector-scroll').forEach((el) => {
    let henGioAn = null;
    const hienThanhCuon = () => {
      el.classList.add('is-scrolling');
      clearTimeout(henGioAn);
      henGioAn = setTimeout(() => el.classList.remove('is-scrolling'), 1000);
    };
    el.addEventListener('scroll', hienThanhCuon, { passive: true });
    el.addEventListener('wheel', hienThanhCuon, { passive: true });
    el.addEventListener('touchmove', hienThanhCuon, { passive: true });
  });

  // Thư viện & Bảng tra
  document.getElementById('libSearch').addEventListener('input', veThuVien);
  document.querySelectorAll('#libFilters .pill-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      boLocThuVien = btn.dataset.filter;
      document.querySelectorAll('#libFilters .pill-btn').forEach((b) => b.classList.toggle('active', b === btn));
      veThuVien();
    });
  });
  document.getElementById('refSearch').addEventListener('input', veBangTra);
}

// =========================================================================
// 13. KHỞI CHẠY ỨNG DỤNG
// =========================================================================
async function khoiChay() {
  ganSuKienGiaoDien();
  capNhatKichThuocKhung3D();

  try {
    const [coRes, xuongRes, catRes, quizRes] = await Promise.all([
      fetch('./data/muscular-system.json').then((r) => r.json()),
      fetch('./data/skeletal-system.json').then((r) => r.json()),
      fetch('./data/catalog.json').then((r) => r.json()),
      fetch('./data/quiz.json').then((r) => r.json()),
    ]);

    trangThai.duLieuCoToanThan = coRes;
    trangThai.duLieuXuongToanThan = xuongRes;
    trangThai.danhMuc = catRes;
    trangThai.nganHangQuiz = quizRes.questions || [];

    const tongMoHinh = 2 + catRes.muscles.length + catRes.bones.length + catRes.movements.length;
    document.getElementById('headerCountPill').textContent = `${tongMoHinh} mô hình · ${trangThai.nganHangQuiz.length} câu hỏi`;

    veThuVien();
    veBangTra();
    batDauQuiz('random');
    await chuyenCheDo3D('muscular-whole');
  } catch (err) {
    loaderText.textContent = 'Lỗi tải dữ liệu giải phẫu. Vui lòng mở qua máy chủ cục bộ hoặc tải lại trang.';
    console.error(err);
  }
}

khoiChay();

// Đăng ký bộ đệm nền PWA để cài được lên màn hình chính iPhone / iPad / Máy tính
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}
