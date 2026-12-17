'use strict';

document.addEventListener('DOMContentLoaded', function () {
    var form = document.querySelector('[data-reservation-form]');
    if (form) {
        var source = form.querySelector('[data-source]');
        var arrivalWrap = form.querySelector('[data-arrival-wrap]');
        var arrival = form.querySelector('[name="arrival_date"]');
        var roomWrap = form.querySelector('[data-room-wrap]');
        var typeSelect = form.querySelector('[data-room-type]');
        var roomSelect = form.querySelector('[data-room-id]');
        var departure = form.querySelector('[name="departure_date"]');
        var estimate = form.querySelector('[data-rate-estimate]');
        var updateSource = function () {
            var walkIn = source.value === 'walk_in';
            arrivalWrap.hidden = walkIn;
            arrival.required = !walkIn;
            roomWrap.hidden = !walkIn;
            roomSelect.required = walkIn;
        };
        var filterRooms = function () {
            Array.prototype.forEach.call(roomSelect.options, function (option) {
                if (!option.value) return;
                option.hidden = option.getAttribute('data-type') !== typeSelect.value;
            });
            if (roomSelect.selectedOptions.length && roomSelect.selectedOptions[0].hidden) {
                roomSelect.value = '';
            }
        };
        var updateEstimate = function () {
            var start = arrival.value;
            var end = departure.value;
            if (!start || !end || !typeSelect.value) return;
            var params = new URLSearchParams({
                page: 'front/reservations/new',
                format: 'estimate',
                type: typeSelect.value,
                from: start,
                to: end
            });
            estimate.textContent = 'Menghitung estimasi tarif malam...';
            fetch('index.php?' + params.toString(), { headers: { 'Accept': 'application/json' } })
                .then(function (response) { return response.json().then(function (data) { return { ok: response.ok, data: data }; }); })
                .then(function (result) {
                    if (!result.ok) throw new Error(result.data.error || 'Estimasi tarif tidak tersedia.');
                    var total = new Intl.NumberFormat('id-ID').format(result.data.total);
                    var summary = result.data.nights.map(function (night) {
                        return night.date + ': Rp ' + new Intl.NumberFormat('id-ID').format(night.rate) + ' (' + night.basis + ')';
                    }).join(' · ');
                    estimate.textContent = 'Estimasi ' + result.data.nights.length + ' malam: Rp ' + total + '. ' + summary;
                })
                .catch(function (error) {
                    estimate.textContent = 'Estimasi belum tersedia. ' + error.message;
                });
        };
        source.addEventListener('change', updateSource);
        typeSelect.addEventListener('change', filterRooms);
        source.addEventListener('change', updateEstimate);
        arrival.addEventListener('change', updateEstimate);
        departure.addEventListener('change', updateEstimate);
        typeSelect.addEventListener('change', updateEstimate);
        updateSource();
        filterRooms();
        updateEstimate();
    }

    document.querySelectorAll('form[data-confirm]').forEach(function (formElement) {
        formElement.addEventListener('submit', function (event) {
            if (!window.confirm(formElement.getAttribute('data-confirm'))) {
                event.preventDefault();
            }
        });
    });

    if (window.location.search.indexOf('page=front%2Frooms') !== -1 ||
        window.location.search.indexOf('page=front/rooms') !== -1) {
        window.setTimeout(function () { window.location.reload(); }, 30000);
    }

    document.querySelectorAll('form').forEach(function (formElement) {
        formElement.addEventListener('submit', function () {
            var button = formElement.querySelector('button[type="submit"]');
            if (button && !formElement.hasAttribute('data-confirm')) {
                window.setTimeout(function () { button.disabled = true; }, 0);
            }
        });
    });
});
