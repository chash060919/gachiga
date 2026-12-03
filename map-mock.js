
/* 같이가: 카카오맵 실제 지도 렌더러 */
(function (root) {
  'use strict';

  let renderToken = 0;
  let participantMarkers = [];

  function searchRelatedPlaces(places, status, keyword, isCurrent, callback) {
    const compact = text => text.toLowerCase().replace(/\s+/g, '');
    const query = compact(keyword);
    const queries = [keyword];
    if (/^[가-힣]{2,}대(?:학교)?$/.test(query)) {
      const university = query.replace(/대학교$/, '대');
      queries.push(`${university} 건물`, `${university} 셔틀`);
      const fullName = `${university}학교`;
      queries.push(query === fullName ? university : fullName);
    }

    const responses = new Map();
    for (const term of queries) {
      places.keywordSearch(term, (results, resultStatus) => {
        if (!isCurrent()) return;
        responses.set(term, {
          results: resultStatus === status.OK ? results : [],
          failed: resultStatus === status.ERROR
        });
        const base = responses.get(keyword);
        if (responses.size !== queries.length) return;

        const unique = new Map();
        const matchingNames = [query, query.replace(/대학교$/, '대')];
        for (const candidate of queries) {
          for (const result of responses.get(candidate)?.results || []) {
            const matches = matchingNames.some(name => compact(result.place_name).includes(name));
            if (candidate !== keyword && !matches) continue;
            const key = result.id || `${result.place_name}:${result.x}:${result.y}`;
            if (!unique.has(key)) unique.set(key, { result, matches });
          }
        }
        const resultsToShow = [...unique.values()]
          .sort((a, b) => Number(b.matches) - Number(a.matches))
          .slice(0, 20)
          .map(entry => entry.result);
        callback(resultsToShow, base.failed);
      }, { size: 15 });
    }
  }

let latestLocations = [];

function showParticipantLocations(locations) {
  latestLocations = Array.isArray(locations) ? locations : [];

  const map = root.GachigaMap.currentMap;
  if (!map || !root.kakao?.maps) return;

  participantMarkers.forEach(marker => marker.setMap(null));
  participantMarkers = [];

  const colors = [
    '#3B82F6',
    '#F97316',
    '#A855F7',
    '#16A34A',
    '#EC4899',
    '#EAB308',
    '#06B6D4',
    '#EF4444'
  ];

  latestLocations.forEach(person => {
    const position = new root.kakao.maps.LatLng(
      person.latitude,
      person.longitude
    );

    // UID를 기준으로 항상 같은 색상 선택
    let hash = 0;
    for (let i = 0; i < person.uid.length; i++) {
      hash = (hash * 31 + person.uid.charCodeAt(i)) >>> 0;
    }

    const color = colors[hash % colors.length];
    const name = person.displayName || '참여자';
    const bubble = String(person.bubble || '').trim().slice(0, 35);

    // 사용자별 색상 마커
    const marker = new root.kakao.maps.Marker({
      map,
      position,
      title: name
    });

    // 마커 옆에 이름 표시
    const label = new root.kakao.maps.CustomOverlay({
      map,
      position,
      content: `
        <div style="
          background:${color};
          color:white;
          padding:6px 11px;
          border-radius:15px;
          font-size:12px;
          font-weight:bold;
          white-space:nowrap;
          box-shadow:0 2px 6px rgba(0,0,0,0.2);
          margin-bottom:42px;
        ">
          ${name.replace(/[&<>"']/g, char => ({
            '&':'&amp;',
            '<':'&lt;',
            '>':'&gt;',
            '"':'&quot;',
            "'":'&#39;'
          })[char])}
        </div>
      `,
      yAnchor: 1
    });

  participantMarkers.push(marker);
  participantMarkers.push(label);
  });
}
  function render(participants, room) {
    const token = ++renderToken;

    // 지도가 들어갈 영역을 만듭니다.
    requestAnimationFrame(() => {
      if (token !== renderToken) return;

      const container = document.getElementById('gachiga-kakao-map');
      const status = document.getElementById('gps-status');

      if (!container) return;

      if (!root.kakao || !root.kakao.maps) {
        if (status) {
          status.textContent =
            '카카오맵을 불러오지 못했어요. JavaScript 키와 도메인 설정을 확인해 주세요.';
        }
        return;
      }

      const defaultPosition = new root.kakao.maps.LatLng(
        37.5665,
        126.9780
      );

      const map = new root.kakao.maps.Map(container, {
        center: defaultPosition,
        level: 5
      });
      root.GachigaMap.currentMap = map;
      showParticipantLocations(latestLocations);

      const place = String(room?.place || '').trim();
      const searchForm = document.getElementById('gachiga-place-search');
      const searchInput = searchForm.elements.keyword;
      const resultsList = document.getElementById('gachiga-place-results');
      const searchStatus = document.getElementById('gachiga-place-status');

      if (!root.kakao.maps.services) {
        if (status) status.textContent = '장소 검색 기능을 불러오지 못했어요.';
        return;
      }

      const places = new root.kakao.maps.services.Places();
      const geocoder = new root.kakao.maps.services.Geocoder();
      const serviceStatus = root.kakao.maps.services.Status;
      let searchVersion = 0;
      let searchTimer;
      let searchMarker;
      let showingSearchResult = false;

      function searchPlaces(delay) {
        clearTimeout(searchTimer);
        const version = ++searchVersion;
        const keyword = searchInput.value.trim();
        resultsList.replaceChildren();
        searchStatus.textContent = keyword ? '장소를 검색하고 있어요.' : '';
        if (!keyword) return;

        searchTimer = setTimeout(() => {
          if (!searchForm.isConnected || version !== searchVersion) return;
          const isCurrent = () => searchForm.isConnected && version === searchVersion;
          searchRelatedPlaces(places, serviceStatus, keyword, isCurrent, (results, failed) => {
            if (!results.length) {
              searchStatus.textContent = failed
                ? '검색에 실패했어요. 다시 시도해 주세요.'
                : '관련 장소를 찾지 못했어요.';
              return;
            }

            searchStatus.textContent = `관련 장소 ${results.length}개`;
            const items = [];
            for (const result of results) {
              const item = document.createElement('li');
              const button = document.createElement('button');
              button.type = 'button';
              const name = document.createElement('strong');
              name.textContent = result.place_name;
              const address = document.createElement('small');
              address.textContent = result.road_address_name || result.address_name;
              button.append(name, address);
              button.addEventListener('click', () => {
                const position = new root.kakao.maps.LatLng(Number(result.y), Number(result.x));
                showingSearchResult = true;
                searchMarker?.setMap(null);
                searchMarker = new root.kakao.maps.Marker({ map, position, title: result.place_name });
                map.setCenter(position);
                searchStatus.textContent = `지도에 표시한 장소 · ${result.place_name}`;
              });
              item.append(button);
              items.push(item);
            }
            resultsList.replaceChildren(...items);
          });
        }, delay);
      }

      searchInput.disabled = false;
      searchForm.querySelector('button').disabled = false;
      searchInput.addEventListener('input', event => {
        if (!event.isComposing) searchPlaces(350);
      });
      searchInput.addEventListener('compositionend', () => searchPlaces(350));
      searchForm.addEventListener('submit', event => {
        event.preventDefault();
        searchPlaces(0);
      });
      if (!place) {
        if (status) status.textContent = '약속 장소가 아직 입력되지 않았어요.';
        return;
      }

      function showPlace(position, placeName) {
        if (token !== renderToken || !container.isConnected) return;

        if (!showingSearchResult) map.setCenter(position);
        root.GachigaMap.destination = {
          roomId: room.id,
          place: room.place,
          latitude: position.getLat(),
          longitude: position.getLng()
        };

        new root.kakao.maps.Marker({
          map: map,
          position: position,
          title: placeName
        });

        if (status) {
          status.textContent = `약속 장소: ${placeName}`;
        }
      }

      // 먼저 장소 이름으로 검색합니다.
      places.keywordSearch(place, (data, resultStatus) => {
        if (token !== renderToken) return;

        if (
          resultStatus === root.kakao.maps.services.Status.OK &&
          data.length > 0
        ) {
          const result = data[0];
          const position = new root.kakao.maps.LatLng(
            Number(result.y),
            Number(result.x)
          );

          showPlace(position, result.place_name);
          return;
        }

        // 장소 검색에 실패하면 주소로 검색합니다.
        geocoder.addressSearch(place, (results, addressStatus) => {
          if (token !== renderToken) return;

          if (
            addressStatus === root.kakao.maps.services.Status.OK &&
            results.length > 0
          ) {
            const result = results[0];
            const position = new root.kakao.maps.LatLng(
              Number(result.y),
              Number(result.x)
            );

            showPlace(position, place);
          } else if (status) {
            status.textContent =
              '장소를 찾지 못했어요. 약속 장소를 더 구체적으로 입력해 주세요.';
          }
        });
      });
    });

    return `
  <button
    type="button"
    id="gachiga-my-location"
    class="button secondary"
    style="margin-bottom:12px;"
  >
    📍 내 위치 표시
  </button>

  <form id="gachiga-place-search" class="map-place-search" role="search">
    <label for="gachiga-place-keyword">지도에서 장소 검색</label>
    <div class="field map-place-search-row">
      <input id="gachiga-place-keyword" name="keyword" type="search"
        maxlength="100" placeholder="예: 성수역" autocomplete="off" disabled>
      <button class="button secondary" type="submit" disabled>검색</button>
    </div>
    <p class="hint" id="gachiga-place-status" role="status"></p>
    <ul id="gachiga-place-results" class="map-place-results" aria-label="관련 장소"></ul>
  </form>

  <div
    id="gachiga-kakao-map"
    aria-label="카카오 실제 지도"
    style="width:100%; height:360px; border-radius:18px;"
  ></div>
`;
  }
function showMyLocation() {
  const map = root.GachigaMap.currentMap;
  const status = document.getElementById('gps-status');

  if (!navigator.geolocation) {
    if (status) status.textContent = '이 브라우저는 위치 기능을 지원하지 않아요.';
    return;
  }

  if (status) status.textContent = '현재 위치를 확인하고 있어요.';

  const onSuccess = (position) => {
      const myPosition = new root.kakao.maps.LatLng(
        position.coords.latitude,
        position.coords.longitude
      );

      map.setCenter(myPosition);

      new root.kakao.maps.Marker({
        map: map,
        position: myPosition,
        title: '내 현재 위치'
      });

      if (status) status.textContent = '내 현재 위치를 지도에 표시했어요.';
    };
  const onError = (error, highAccuracy) => {
      if (!status) return;

      if ((error.code === 2 || error.code === 3) && !highAccuracy) {
        status.textContent = '네트워크 위치를 찾지 못해 GPS로 다시 확인하고 있어요. 최대 1분 정도 걸릴 수 있어요.';
        navigator.geolocation.getCurrentPosition(
          onSuccess,
          gpsError => onError(gpsError, true),
          { enableHighAccuracy: true, maximumAge: 0, timeout: 60000 }
        );
        return;
      }

      if (error.code === 1) {
        status.textContent = '위치 권한이 거부됐어요 (오류 1). 브라우저와 기기의 위치 설정에서 허용해 주세요.';
      } else if (error.code === 2) {
        status.textContent = '기기에서 현재 위치를 가져오지 못했어요 (오류 2). 기기의 위치 서비스 상태를 확인해 주세요.';
      } else if (error.code === 3) {
        status.textContent = 'GPS 위치 확인 시간이 초과됐어요 (오류 3). GPS 신호를 받을 수 있는 곳에서 다시 시도해 주세요.';
      } else {
        status.textContent = `위치 확인에 실패했어요 (오류 ${error.code || '알 수 없음'}). 브라우저와 기기의 위치 설정을 확인해 주세요.`;
      }
    };

  navigator.geolocation.getCurrentPosition(
    onSuccess,
    error => onError(error, false),
    { enableHighAccuracy: false, maximumAge: 60000, timeout: 30000 }
  );
}
    root.GachigaMap = {
  render,
  showMyLocation,
  showParticipantLocations,
  currentMap: null
};
})(globalThis);
