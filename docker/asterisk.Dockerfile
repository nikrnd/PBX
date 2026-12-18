# syntax=docker/dockerfile:1
FROM debian:bookworm-slim AS build

# Stable release selected from the official Asterisk 22 LTS release directory.
# The official SHA-256 manifest is checked before extracting the source.
ARG ASTERISK_VERSION=22.11.0
ARG BUILD_JOBS=2

RUN apt-get update \
    && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
       build-essential ca-certificates curl wget bzip2 patch pkg-config python3-dev \
       libedit-dev libsrtp2-dev libjansson-dev libxml2-dev libsqlite3-dev libssl-dev \
       uuid-dev libncurses-dev zlib1g-dev \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /usr/src
RUN set -eux; \
    case "$ASTERISK_VERSION" in 22.[0-9]*.[0-9]*) ;; *) exit 2 ;; esac; \
    curl --fail --show-error --location --proto '=https' --tlsv1.2 --retry 3 \
      "https://downloads.asterisk.org/pub/telephony/asterisk/releases/asterisk-${ASTERISK_VERSION}.tar.gz" \
      --output "asterisk-${ASTERISK_VERSION}.tar.gz"; \
    curl --fail --show-error --location --proto '=https' --tlsv1.2 --retry 3 \
      "https://downloads.asterisk.org/pub/telephony/asterisk/releases/asterisk-${ASTERISK_VERSION}.sha256" \
      --output asterisk.sha256; \
    sha256sum --check --strict asterisk.sha256; \
    mkdir asterisk; \
    tar --extract --gzip --file "asterisk-${ASTERISK_VERSION}.tar.gz" --strip-components=1 --directory asterisk

WORKDIR /usr/src/asterisk
RUN ./configure --prefix=/usr --libdir=/usr/lib --sysconfdir=/etc --localstatedir=/var \
      --with-pjproject-bundled \
    && make menuselect.makeopts \
    && menuselect/menuselect --disable BUILD_NATIVE \
       --disable-category MENUSELECT_CORE_SOUNDS \
       --disable-category MENUSELECT_EXTRA_SOUNDS \
       --disable-category MENUSELECT_MOH \
       --enable CORE-SOUNDS-EN-WAV \
       --enable app_voicemail --enable cdr_custom --enable cdr_manager --enable chan_pjsip \
       --enable res_pjsip_outbound_registration --enable res_srtp --enable res_pjsip_sdp_rtp \
       --enable res_pjsip_endpoint_identifier_ip \
       --enable res_pjsip_endpoint_identifier_user \
       menuselect.makeopts \
    && make -j"${BUILD_JOBS}" \
    && make DESTDIR=/asterisk-root install \
    && mkdir -p /runtime-sounds \
    && find /asterisk-root -type d -path '*/asterisk/sounds' \
       -exec cp -a '{}/.' /runtime-sounds/ ';' \
    && test -f /runtime-sounds/en/vm-password.wav \
    && for module in app_dial app_voicemail cdr_custom cdr_manager chan_pjsip res_pjsip \
         res_pjsip_outbound_registration res_pjsip_endpoint_identifier_ip \
         res_pjsip_endpoint_identifier_user res_srtp res_rtp_asterisk pbx_config \
         func_cdr func_strings func_timeout codec_alaw codec_ulaw format_wav bridge_simple; \
       do test -f "/asterisk-root/usr/lib/asterisk/modules/${module}.so"; done

# Stasis and the configuration API need the XML documentation at startup.
# Checking only the executable and .so files does not verify a runnable install.
# Asterisk keeps that file parsed in memory: the long descriptions are dropped, the definitions stay.
COPY docker/trim-docs.py /usr/src/trim-docs.py
RUN set -eu; docs=/asterisk-root/var/lib/asterisk/documentation/core-en_US.xml; \
    test -s "$docs"; \
    python3 -I /usr/src/trim-docs.py "$docs" /tmp/core.xml; \
    cat /tmp/core.xml > "$docs"; \
    grep -q 'declined_message_types' "$docs"

# Debug symbols, C headers, manual pages and the pages of the disabled HTTP server are not used at runtime.
RUN find /asterisk-root/usr/lib /asterisk-root/usr/sbin -type f \( -name '*.so' -o -name '*.so.*' -o -path '*/sbin/*' \) \
      -exec sh -c 'for file; do ! readelf -h "$file" >/dev/null 2>&1 || strip --strip-unneeded "$file"; done' _ {} + \
    && rm -rf /asterisk-root/usr/include /asterisk-root/usr/share/man /asterisk-root/var/lib/asterisk/static-http

FROM debian:bookworm-slim
# Fewer malloc arenas: with tens of mostly idle threads glibc would otherwise hold on to freed memory.
ENV TZ=Europe/Rome CENTRALINO_DATA_DIR=/var/lib/centralino MALLOC_ARENA_MAX=2

RUN apt-get update \
    && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
       ca-certificates tzdata libedit2 libsrtp2-1 libjansson4 libxml2 libsqlite3-0 \
       libssl3 libuuid1 libncurses6 libncursesw6 libtinfo6 zlib1g libstdc++6 \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --gid 10001 centralino \
    && useradd --uid 10001 --gid 10001 --no-create-home --shell /usr/sbin/nologin centralino \
    && mkdir -p /var/lib/centralino \
    && chown 10001:10001 /var/lib/centralino

COPY --from=build /asterisk-root/usr/ /usr/
# Preserve all installed runtime data, including documentation and its schemas.
COPY --from=build /asterisk-root/var/lib/asterisk/ /var/lib/asterisk/
COPY --chmod=755 docker/asterisk-entrypoint.sh /usr/local/bin/asterisk-entrypoint
COPY --chmod=755 docker/asterisk-health.sh /usr/local/bin/asterisk-health
COPY --chmod=755 docker/asterisk-port-check.sh /usr/local/bin/asterisk-port-check
COPY --chmod=755 docker/asterisk-check-data.sh /usr/local/bin/asterisk-check-data
COPY --chmod=755 docker/asterisk-smoke.sh /usr/local/bin/asterisk-smoke

# Fail at build time if a shared library required by the executable or any
# selected module was omitted from the runtime stage.
RUN set -eu; \
    ldconfig; \
    (ldd /usr/sbin/asterisk /usr/lib/asterisk/modules/*.so || true) > /tmp/asterisk-libraries 2>&1; \
    if grep -q 'not found' /tmp/asterisk-libraries; then cat /tmp/asterisk-libraries; exit 1; fi; \
    rm /tmp/asterisk-libraries; \
    /usr/sbin/asterisk -V

USER 10001:10001
RUN /usr/local/bin/asterisk-check-data && /usr/local/bin/asterisk-smoke
ENTRYPOINT ["/usr/local/bin/asterisk-entrypoint"]
