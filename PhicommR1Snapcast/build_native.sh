#!/usr/bin/env bash
# Cross-compile Snapcast client (snapclient v0.31.0) for Android 5.1.1 (API 21, armeabi-v7a)
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BUILD_ROOT="${SCRIPT_DIR}/native_build"
SRC_DIR="${BUILD_ROOT}/src"
WORK_DIR="${BUILD_ROOT}/work"
PREFIX="${BUILD_ROOT}/sysroot"
COMPAT_DIR="${SCRIPT_DIR}/../PhicommR1AirPlay2/native_compat"
JNILIBS_DIR="${SCRIPT_DIR}/app/src/main/jniLibs/armeabi-v7a"

API_LEVEL=21
TARGET_TRIPLE="armv7a-linux-androideabi"
HOST_TRIPLE="arm-linux-androideabi"

ALSALIB_VER="1.2.12"
ASIO_VER="1.30.2"
SNAPCAST_VER="0.31.0"

if command -v nproc >/dev/null 2>&1; then
    JOBS="$(nproc)"
else
    JOBS="$(sysctl -n hw.ncpu 2>/dev/null || echo 4)"
fi

NDK_DIR="${ANDROID_NDK_HOME:-${ANDROID_NDK_ROOT:-/opt/android-sdk/ndk/26.3.11579264}}"
HOST_OS="$(uname -s)"
case "${HOST_OS}" in
    Darwin) HOST_TAG="darwin-x86_64" ;;
    Linux)  HOST_TAG="linux-x86_64" ;;
    *) echo "Unsupported OS: ${HOST_OS}" >&2; exit 1 ;;
esac

TOOLCHAIN="${NDK_DIR}/toolchains/llvm/prebuilt/${HOST_TAG}"
export CC="${TOOLCHAIN}/bin/${TARGET_TRIPLE}${API_LEVEL}-clang"
export CXX="${TOOLCHAIN}/bin/${TARGET_TRIPLE}${API_LEVEL}-clang++"
export AR="${TOOLCHAIN}/bin/llvm-ar"
export RANLIB="${TOOLCHAIN}/bin/llvm-ranlib"
export STRIP="${TOOLCHAIN}/bin/llvm-strip"
export READELF="${TOOLCHAIN}/bin/llvm-readelf"

ARCH_CFLAGS="-march=armv7-a -mfloat-abi=softfp -mfpu=neon -fPIC -Os -ffunction-sections -fdata-sections"
ARCH_LDFLAGS="-Wl,--gc-sections"

export PKG_CONFIG_PATH="${PREFIX}/lib/pkgconfig"
export PKG_CONFIG_LIBDIR="${PREFIX}/lib/pkgconfig"

mkdir -p "${SRC_DIR}" "${WORK_DIR}" "${PREFIX}/lib" "${PREFIX}/include" "${JNILIBS_DIR}"

download_if_missing() {
    local url="$1"
    local out="$2"
    if [[ ! -f "${out}" ]]; then
        echo "--> Downloading $(basename "${out}")..."
        curl -fSL --retry 3 -o "${out}" "${url}"
    fi
}

echo "=== [1/4] Building Android API 21 compat shim ==="
"${CC}" ${ARCH_CFLAGS} -c "${COMPAT_DIR}/android_api21_compat.c" -o "${WORK_DIR}/android_api21_compat.o"
"${AR}" rcs "${PREFIX}/lib/libandroid_compat.a" "${WORK_DIR}/android_api21_compat.o"
cp "${COMPAT_DIR}/android_api21_compat.h" "${PREFIX}/include/android_api21_compat.h"
COMPAT_CFLAGS="-include ${PREFIX}/include/android_api21_compat.h"
COMPAT_LIBS="-L${PREFIX}/lib -landroid_compat"

if [[ ! -f "${PREFIX}/lib/libasound.a" ]]; then
    echo "=== [2/4] Building alsa-lib ${ALSALIB_VER} ==="
    TAR="${SRC_DIR}/alsa-lib-${ALSALIB_VER}.tar.bz2"
    download_if_missing "https://www.alsa-project.org/files/pub/lib/alsa-lib-${ALSALIB_VER}.tar.bz2" "${TAR}"
    rm -rf "${WORK_DIR}/alsa-lib-${ALSALIB_VER}"
    tar -xf "${TAR}" -C "${WORK_DIR}"
    pushd "${WORK_DIR}/alsa-lib-${ALSALIB_VER}" >/dev/null
    ac_cv_header_sys_shm_h=no \
    CFLAGS="${ARCH_CFLAGS} ${COMPAT_CFLAGS}" LDFLAGS="${ARCH_LDFLAGS} ${COMPAT_LIBS}" \
        ./configure --host="${HOST_TRIPLE}" --prefix="${PREFIX}" \
        --enable-static --disable-shared --disable-python \
        --disable-ucm --disable-topology \
        --with-pcm-plugins=hw,plug,copy,linear,rate,softvol,route \
        --with-ctl-plugins=hw \
        --with-alsa-devdir=/dev/snd \
        --with-configdir=/data/data/com.phicomm.r1.snapcast/files/alsa \
        --with-plugindir=/data/data/com.phicomm.r1.snapcast/files/alsa/plugins
    make -j"${JOBS}"
    make install
    popd >/dev/null
fi

if [[ ! -f "${PREFIX}/include/asio.hpp" ]]; then
    echo "=== [3/4] Installing Asio ${ASIO_VER} headers ==="
    TAR="${SRC_DIR}/asio-${ASIO_VER}.tar.bz2"
    download_if_missing "https://downloads.sourceforge.net/project/asio/asio/${ASIO_VER}%20%28Stable%29/asio-${ASIO_VER}.tar.bz2" "${TAR}"
    rm -rf "${WORK_DIR}/asio-${ASIO_VER}"
    tar -xf "${TAR}" -C "${WORK_DIR}"
    cp -r "${WORK_DIR}/asio-${ASIO_VER}/include/"* "${PREFIX}/include/"
fi

echo "=== [4/4] Building snapclient ${SNAPCAST_VER} ==="
TAR="${SRC_DIR}/snapcast-${SNAPCAST_VER}.tar.gz"
download_if_missing "https://github.com/badaix/snapcast/archive/refs/tags/v${SNAPCAST_VER}.tar.gz" "${TAR}"
rm -rf "${WORK_DIR}/snapcast-${SNAPCAST_VER}"
tar -xf "${TAR}" -C "${WORK_DIR}"

# Use Linux ALSA + header-only Boost path instead of Android Studio Prefab (oboe)
sed -i 's/if(NOT WIN32 AND NOT ANDROID)/if(TRUE)/g; s/if(NOT ANDROID)/if(TRUE)/g; s/elseif(NOT ANDROID)/elseif(TRUE)/g; s/if(ANDROID)/if(FALSE)/g; s/HAS_DAEMON/DISABLED_HAS_DAEMON/g' \
    "${WORK_DIR}/snapcast-${SNAPCAST_VER}/CMakeLists.txt" \
    "${WORK_DIR}/snapcast-${SNAPCAST_VER}/common/CMakeLists.txt" \
    "${WORK_DIR}/snapcast-${SNAPCAST_VER}/client/CMakeLists.txt"
sed -i 's/add_compile_definitions(HAS_ALSA)/add_compile_definitions(HAS_ALSA HAS_OPENSL)/g' \
    "${WORK_DIR}/snapcast-${SNAPCAST_VER}/CMakeLists.txt"
sed -i 's|list(APPEND CLIENT_SOURCES player/alsa_player.cpp)|list(APPEND CLIENT_SOURCES player/alsa_player.cpp player/opensl_player.cpp)|g' \
    "${WORK_DIR}/snapcast-${SNAPCAST_VER}/client/CMakeLists.txt"
sed -i 's/#ifdef SUPPORTS_VOLUME_SCRIPT/#if 0/g' \
    "${WORK_DIR}/snapcast-${SNAPCAST_VER}/client/player/player.cpp" \
    "${WORK_DIR}/snapcast-${SNAPCAST_VER}/client/player/player.hpp"
sed -i 's/lockf(pidFilehandle_, F_TLOCK, 0)/0/g' \
    "${WORK_DIR}/snapcast-${SNAPCAST_VER}/common/daemon.cpp"

CMAKE_BUILD="${WORK_DIR}/snapcast-build"
rm -rf "${CMAKE_BUILD}"
mkdir -p "${CMAKE_BUILD}"

SSL_SYSROOT="/airplay2_sysroot"
if [[ ! -d "${SSL_SYSROOT}" ]]; then
    SSL_SYSROOT="${PREFIX}"
fi

# Stage header-only Boost from host /usr/include/boost without polluting system includes
if [[ ! -d "${PREFIX}/include/boost" && -d "/usr/include/boost" ]]; then
    cp -r /usr/include/boost "${PREFIX}/include/boost"
fi

cmake -S "${WORK_DIR}/snapcast-${SNAPCAST_VER}" -B "${CMAKE_BUILD}" \
    -DCMAKE_TOOLCHAIN_FILE="${NDK_DIR}/build/cmake/android.toolchain.cmake" \
    -DANDROID_ABI=armeabi-v7a \
    -DANDROID_PLATFORM="android-${API_LEVEL}" \
    -DANDROID_STL=c++_static \
    -DCMAKE_BUILD_TYPE=Release \
    -DCMAKE_FIND_ROOT_PATH="${PREFIX};${SSL_SYSROOT}" \
    -DBoost_INCLUDE_DIR="${PREFIX}/include" \
    -DBUILD_SERVER=OFF \
    -DBUILD_CLIENT=ON \
    -DBUILD_WITH_ALSA=ON \
    -DBUILD_WITH_PULSE=OFF \
    -DBUILD_WITH_FLAC=OFF \
    -DBUILD_WITH_VORBIS=OFF \
    -DBUILD_WITH_OPUS=OFF \
    -DBUILD_WITH_AVAHI=OFF \
    -DBUILD_WITH_SOXR=OFF \
    -DBUILD_WITH_TREMOR=OFF \
    -DBUILD_WITH_EXPAT=OFF \
    -DOPENSSL_ROOT_DIR="${SSL_SYSROOT}" \
    -DOPENSSL_INCLUDE_DIR="${SSL_SYSROOT}/include" \
    -DOPENSSL_CRYPTO_LIBRARY="${SSL_SYSROOT}/lib/libcrypto.a" \
    -DOPENSSL_SSL_LIBRARY="${SSL_SYSROOT}/lib/libssl.a" \
    -DALSA_INCLUDE_DIR="${PREFIX}/include" \
    -DALSA_LIBRARY="${PREFIX}/lib/libasound.a" \
    -DASIO_INCLUDE_DIR="${PREFIX}/include" \
    -DCMAKE_C_FLAGS="${ARCH_CFLAGS} -fPIE ${COMPAT_CFLAGS} -I${PREFIX}/include" \
    -DCMAKE_CXX_FLAGS="${ARCH_CFLAGS} -fPIE -I${PREFIX}/include" \
    -DCMAKE_EXE_LINKER_FLAGS="-fPIE -pie -static-libstdc++ ${ARCH_LDFLAGS} ${COMPAT_LIBS} -lOpenSLES -llog -lm -ldl"

cmake --build "${CMAKE_BUILD}" --target snapclient -j"${JOBS}"

cp "${CMAKE_BUILD}/../snapcast-${SNAPCAST_VER}/bin/snapclient" "${JNILIBS_DIR}/libsnapclient.so" 2>/dev/null || \
    cp "$(find "${CMAKE_BUILD}" -name snapclient -type f | head -n 1)" "${JNILIBS_DIR}/libsnapclient.so"
"${STRIP}" --strip-unneeded "${JNILIBS_DIR}/libsnapclient.so"

ls -lh "${JNILIBS_DIR}/libsnapclient.so"
file "${JNILIBS_DIR}/libsnapclient.so"
"${READELF}" -d "${JNILIBS_DIR}/libsnapclient.so" | grep -E "NEEDED|FLAGS_1" || true
echo "Done."
