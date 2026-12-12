(() => {
  'use strict';

  const Y = window.Yamu;
  document.body.classList.toggle('presentation', new URLSearchParams(location.search).has('presentation'));
  const app = document.getElementById('phone-app');
  const { icon, money, places, escaped } = Y;
  const initialUI = { tab: 'ride', view: 'home', pickup: 'badulla', drop: '', stop: '', note: '', scheduledAt: 0,
    field: 'drop', query: '', notice: '', error: false, receipt: '', lastActive: '', draft: '', supportDraft: '', safetyDraft: '' };
  const ui = { ...initialUI };
  const auth = window.YamuAuth.create('rider', render);
  const tracking = new URLSearchParams(location.search).get('track');
  document.body.classList.toggle('tracking', Boolean(tracking));
  document.getElementById('brand').innerHTML = Y.logo('Rider');

  const button = (label, action, css = 'primary block') => '<button type="button" class="' + css + '" data-act="' + action + '">' + label + '</button>';
  const heading = (label, title, back) => '<header class="page-heading">' +
    (back ? button(icon('back', 15) + ' Back', back, 'text-button') : '') +
    '<div class="kicker">' + label + '</div><h2>' + title + '</h2></header>';

  function mapArea(pickup, drop, trip, compact = false) {
    return '<div class="map-area' + (compact ? ' small-map' : '') + '">' + Y.map(pickup, drop, trip) +
      '<div class="map-top"><span class="map-chip">' + icon('pin', 13) + ' Uva Province</span>' +
      '<span class="map-chip">' + (drop ? 'Taxi route' : 'Pilot area') + '</span></div>' +
      '<span class="map-credit">Illustrated demo map</span>' +
      (!drop ? '<button class="round-button map-action" data-act="locate" aria-label="Use demo pickup">' + icon('locate', 17) + '</button>' : '') + '</div>';
  }

  function placeRow(key, action, mark = 'pin') {
    const place = places[key];
    return '<button class="line-button" data-act="' + action + '" data-id="' + key + '"><span class="tile-icon">' + icon(mark, 17) +
      '</span><span><strong>' + place.name + '</strong><small>' + place.area + ' · ' + place.detail +
      '</small></span>' + icon('chevron', 14) + '</button>';
  }

  function home() {
    return mapArea(ui.pickup) + '<section class="sheet"><h2>Hi, Amaya.</h2><p class="subline">Your next ride starts here.</p>' +
      button(icon('search', 18) + ' Where to?' + icon('arrow', 17), 'destination', 'primary block destination-cta lime') +
      '<div class="section-label">Popular in Uva</div>' + placeRow('ella', 'quick-drop', 'train') + placeRow('bridge', 'quick-drop', 'hills') +
      '</section>';
  }

  function searchResults() {
    const query = ui.query.trim().toLowerCase();
    const excluded = ['pickup', 'drop', 'stop'].filter((key) => key !== ui.field).map((key) => ui[key]);
    const results = Object.entries(places).filter(([key, place]) => !excluded.includes(key) &&
      [place.name, place.area, place.detail].some((part) => part.toLowerCase().includes(query)));
    return results.length ? results.map(([key]) => placeRow(key, 'select-place')).join('') :
      '<div class="empty">No matching demo landmarks. Try Badulla, Ella or Monaragala.</div>';
  }

  function destination() {
    return heading('Plan a taxi', 'Where are you going?', 'home') + '<section class="page-body">' +
      '<div class="select-row">' + ['pickup', 'drop'].map((field) => '<button class="secondary" data-act="field" data-id="' +
        field + '" aria-pressed="' + (field === ui.field) + '"><small>' + (field === 'drop' ? 'Drop-off' : 'Pickup') + '</small>' +
        (places[ui[field]]?.name || 'Choose destination') + '</button>').join('') + '</div>' +
      '<label class="field-label">Search ' + ({ pickup: 'pickup', drop: 'destination', stop: 'stop' }[ui.field]) +
      '<input class="field" id="place-search" type="search" autocomplete="off" value="' + escaped(ui.query) +
      '" placeholder="Town, station or landmark"></label><div class="section-label">Demo landmarks</div>' +
      '<div id="place-results">' + searchResults() + '</div>' +
      (ui.drop ? button('Review fare ' + icon('arrow', 16), 'quote', 'primary block') : '') + '</section>';
  }

  function quote(data) {
    const policy = Y.ridePolicy(data);
    const fare = Y.estimate(ui.pickup, ui.drop, ui.stop, policy);
    const restriction = Y.covered(data, ui.pickup)
      ? Y.bookingRestriction(policy, ui.scheduledAt, ui.stop)
      : 'This pickup is outside the enabled demo zones. Choose another pickup or enable the zone in Dispatch.';
    return heading('Your route', 'Review your taxi', 'destination') + mapArea(ui.pickup, ui.drop, { stop: ui.stop }, true) +
      '<section class="sheet">' + Y.routeRows(ui.pickup, ui.drop, ui.stop) +
      '<div class="stack"><div class="ride-card"><img src="assets/taxi.svg" alt=""><span><strong>yamu.taxi</strong><small>Standard car · Up to 4 seats</small></span><span class="fare"><strong>' +
      money(fare.amount) + '</strong><small>Demo estimate</small></span></div>' +
      '<div class="info-card"><span class="tile-icon">' + icon('cash', 18) +
      '</span><div class="detail-grow"><strong>Cash</strong><small>Pay the driver after the ride</small></div><b>' + fare.km + ' km · ' + fare.mins + ' min</b></div>' +
      button(icon('clock', 16) + ' ' + (ui.scheduledAt ? Y.date(ui.scheduledAt) + ' · Edit ride options' : 'Ride options'), 'options', 'secondary block') +
      (ui.note ? '<p class="subline">Pickup note · ' + escaped(ui.note) + '</p>' : '') +
      (restriction ? '<p class="notice error">' + escaped(restriction) + '</p>' :
        '<button type="button" class="primary lime block" data-act="request" data-fare="' + fare.amount + '">' +
        (ui.scheduledAt ? 'Schedule yamu.taxi ' : 'Request yamu.taxi ') + icon('arrow', 16) + '</button>') +
      '</div></section>';
  }

  function options(data) {
    const policy = Y.ridePolicy(data);
    const localTime = (ms) => new Date(ms + 19800000).toISOString().slice(0, 16);
    return heading('Booking details', 'Ride options', 'quote') + '<section class="page-body"><form id="options-form" class="stack">' +
      '<label class="field-label">Pickup note<input class="field" name="note" maxlength="100" placeholder="Meet at the main entrance" value="' + escaped(ui.note) + '"></label>' +
      (policy.stops ? '<label class="field-label">Intermediate stop<select class="field" name="stop"><option value="">Direct ride</option>' +
        Object.entries(places).filter(([key]) => ![ui.pickup, ui.drop].includes(key)).map(([key, place]) =>
          '<option value="' + key + '"' + (key === ui.stop ? ' selected' : '') + '>' + place.name + '</option>').join('') + '</select></label>' :
        '<p class="subline">Intermediate stops are paused. Saving will use a direct ride.</p>') +
      (policy.scheduled ? '<label class="field-label">Schedule pickup in Sri Lanka time<input class="field" name="schedule" type="datetime-local" value="' +
        (ui.scheduledAt ? localTime(ui.scheduledAt) : '') + '"></label><p class="subline">Leave the pickup time blank to request a taxi now.</p>' :
        '<p class="subline">Scheduled booking is paused. Saving will clear the requested pickup time.</p>') +
      '<button class="primary block" type="submit">Save ride options</button></form></section>';
  }

  const stateCopy = {
    requested: ['Finding your taxi', 'Waiting for an online driver to accept.'],
    assigned: ['Your taxi is on the way', 'Check the licence plate before getting in.'],
    arrived: ['Your taxi has arrived', 'Share the pickup PIN with your driver.'],
    in_progress: ['On the way to your stop', 'Pay your driver in cash when you arrive.'],
    at_dropoff: ['You’ve reached your destination', 'Pay the fare shown below in cash. Your receipt appears once the driver confirms payment.'],
  };
  const simulationLabel = {
    requested: 'Simulate driver accepting', assigned: 'Simulate driver arriving',
    arrived: 'Simulate PIN verification', in_progress: 'Simulate arrival at drop-off', at_dropoff: 'Simulate cash trip completion',
  };

  function tripScreen(trip, data) {
    const person = Y.driver(data, trip.driverId);
    const showDriver = Boolean(trip.driverId && person);
    const cancel = ui.view === 'cancel' && Y.cancellable.includes(trip.status);
    if (cancel) return heading('Trip ' + trip.id, 'Cancel this taxi?', 'active') +
      '<section class="page-body"><form id="cancel-form" class="stack"><label class="field-label">Reason<select class="field" name="reason">' +
      '<option>Plans changed</option><option>Pickup was taking too long</option><option>Pickup location was incorrect</option></select></label>' +
      '<button class="primary block" type="submit">Confirm cancellation</button>' + button('Keep my taxi', 'active', 'secondary block') + '</form></section>';
    return mapArea(trip.pickup, trip.drop, trip, true) + '<section class="sheet"><div class="top-line">' + Y.pill(trip.status) +
      '<small>' + trip.id + '</small></div><div class="stack"><div><h2>' + stateCopy[trip.status][0] + '</h2><p class="subline">' +
      stateCopy[trip.status][1] + '</p></div>' +
      (Y.eta(trip) ? '<div>' + Y.eta(trip) + '</div>' : '') +
      (trip.status === 'requested' && trip.searchUntil ? '<div class="info-card accent"><span class="tile-icon">' + icon('radio', 16) +
        '</span><div class="detail-grow"><strong>' + (trip.offerDriverId ? 'Waiting for driver response' :
          Y.ridePolicy(data).automaticMatching ? 'Checking nearby drivers' : 'Waiting for Dispatch') +
        '</strong><small>Time left to find a driver</small></div><b data-countdown="' + trip.searchUntil + '"></b></div>' : '') +
      (showDriver ? '<div class="info-card"><span class="avatar">' + person.initials + '</span><div class="detail-grow"><strong>' +
        person.name + '</strong><small>' + person.color + ' ' + person.car + ' · ' + person.rating +
        ' ★</small></div><b>' + person.plate + '</b></div>' : '') +
      (['assigned', 'arrived'].includes(trip.status) ? '<div class="pin-card">' + icon('shield', 17) + ' Pickup PIN <code>' + trip.pin + '</code></div>' : '') +
      (showDriver ? '<div class="split">' + button(icon('phone', 14) + ' Message driver', 'chat', 'secondary') +
        button(icon('shield', 14) + ' Safety & sharing', 'safety', 'secondary') + '</div>' : '') +
      Y.routeRows(trip.pickup, trip.drop, trip.stop, trip.stopReached) +
      (trip.note ? '<p class="subline">Pickup note · ' + escaped(trip.note) + '</p>' : '') +
      '<div class="info-card"><span class="tile-icon">' + icon('cash', 16) +
      '</span><div class="detail-grow"><strong>Cash fare</strong><small>Pay at drop-off</small></div><b>' + money(trip.amount) + '</b></div>' +
      (Y.cancellable.includes(trip.status) ? button('Cancel taxi', 'cancel', 'text-button danger') : '') +
      '<details class="demo-controls"><summary>Demo controls</summary><div class="stack">' +
      button(trip.status === 'in_progress' && trip.stop && !trip.stopReached ? 'Simulate reaching the stop' : simulationLabel[trip.status], 'simulate', 'secondary block') +
      (trip.status === 'requested' ? button('Simulate no driver available', 'expire', 'text-button') : '') + '</div></details>' +
      '</div></section>';
  }

  function scheduled(trip) {
    return heading(trip.id, 'Scheduled taxi', 'activity') + '<section class="page-body"><div class="stack">' + Y.pill('scheduled') +
      '<p class="notice">Pickup · ' + Y.date(trip.scheduledAt) + ' Sri Lanka time</p>' + Y.routeRows(trip.pickup, trip.drop, trip.stop) +
      '<strong>' + money(trip.amount) + ' · Cash</strong>' +
      button('Start dispatch now (demo)', 'release-scheduled', 'secondary block') +
      button('Cancel scheduled taxi', 'cancel-scheduled', 'text-button danger') + '</div></section>';
  }

  function chat(trip) {
    return heading(trip.id, 'Message driver', 'active') + '<section class="page-body"><div class="stack">' + Y.conversation(trip) +
      '<form id="chat-form" class="stack"><label class="field-label">Message<input class="field" name="message" maxlength="120" required value="' +
      escaped(ui.draft) + '"></label><button class="primary block" type="submit">Send message</button></form></div></section>';
  }

  function safety(trip) {
    const link = new URL(location.href);
    link.search = '';
    link.searchParams.set('track', trip.id);
    return heading(trip.id, 'Safety & sharing', 'active') + '<section class="page-body"><div class="stack">' +
      '<p class="support-copy">Open a view-only trip link in another tab on this browser. The link leaves out the pickup PIN and chat.</p>' +
      '<a class="secondary block" href="' + escaped(link.href) + '" target="_blank" rel="noopener">Open trip tracking link ' + icon('arrow', 16) + '</a>' +
      '<label class="field-label">Tracking link<input class="field" id="tracking-link" readonly value="' + escaped(link.href) + '"></label>' +
      button('Copy tracking link', 'copy-link', 'text-button') +
      '<form id="safety-form" class="stack"><label class="field-label">Safety concern<input class="field" name="subject" required minlength="5" maxlength="160" placeholder="Describe a sample concern" value="' + escaped(ui.safetyDraft) + '"></label>' +
      '<button type="submit" class="secondary block">Send safety alert to demo dispatch</button></form>' +
      '<p class="subline">This alert goes to the demo dashboard in this browser.</p></div></section>';
  }

  function track(data) {
    const trip = data.trips.find((item) => item.id === tracking);
    const visible = trip && Y.active.includes(trip.status);
    return heading('Shared ride', visible ? 'Track taxi' : 'Tracking unavailable') +
      (visible ? mapArea(trip.pickup, trip.drop, trip, true) + '<section class="sheet"><div class="stack">' +
        '<div class="top-line">' + Y.pill(trip.status) + Y.eta(trip) + '</div>' +
        Y.routeRows(trip.pickup, trip.drop, trip.stop, trip.stopReached) + '</div></section>' :
        '<section class="page-body"><p class="notice">This demo link works in the browser that booked the ride while the trip is open.</p></section>');
  }

  function receipt(trip, data) {
    const done = trip.status === 'completed';
    const person = trip.driverId ? Y.driver(data, trip.driverId) : null;
    return heading(trip.id + ' · ' + Y.date(trip.created), done ? 'Trip receipt' : 'Booking closed', 'activity') +
      '<section class="page-body"><div class="stack"><div class="top-line">' + Y.pill(trip.status) + '<strong>' +
      (done ? money(trip.amount) : 'No charge') + '</strong></div>' + Y.routeRows(trip.pickup, trip.drop, trip.stop, trip.stopReached) +
      (done ? Y.fareBreakdown(trip) : '') +
      (done ? '<div class="notice">Paid in cash' + (person ? ' to ' + person.name : '') + '.</div>' :
        '<div class="notice">' + escaped(trip.reason || 'This booking has ended.') + '</div>') +
      (done ? '<div class="section-label">Rate your ride</div><div class="stars">' +
        [1, 2, 3, 4, 5].map((stars) => '<button type="button" data-act="rate" data-id="' + stars +
          '" aria-label="Rate ' + stars + ' out of 5" aria-pressed="' + (trip.rating === stars) + '">' + icon('star', 20) + '</button>').join('') + '</div>' : '') +
      button(done ? 'Book another ride' : 'Try this route again', done ? 'home' : 'retry', 'primary block') +
      button('Get trip support', 'support', 'secondary block') + '</div></section>';
  }

  function activity(data) {
    return heading('Your rides', 'Activity') + '<section class="page-body"><div class="stack">' +
      data.trips.map((trip) => '<button type="button" class="info-card list-card" data-act="open-trip" data-id="' + trip.id +
        '"><span class="tile-icon">' + icon('car', 17) + '</span><span class="detail-grow"><strong>' + places[trip.drop].name +
        '</strong><small>' + Y.date(trip.scheduledAt || trip.created) + ' · ' + Y.statuses[trip.status] + '</small></span><b>' +
        (['cancelled', 'expired'].includes(trip.status) ? 'No charge' : money(trip.amount)) + '</b></button>').join('') + '</div></section>';
  }

  function account() {
    return heading('Your profile', 'Account') + '<section class="page-body"><div class="stack">' +
      '<div class="info-card"><span class="avatar">AP</span><div class="detail-grow"><strong>' + Y.riderName +
      '</strong><small>Demo rider · Uva Province</small></div></div>' +
      '<div class="info-card"><span class="tile-icon">' + icon('cash', 16) + '</span><div class="detail-grow"><strong>Payment</strong><small>Cash in LKR</small></div></div>' +
      '<p class="notice">Demo phone verified</p>' +
      button('Contact support', 'support', 'secondary block') +
      button('Sign out', 'sign-out', 'secondary block') +
      button('Reset demo', 'reset', 'text-button') + '</div></section>';
  }

  function support() {
    const back = ui.receipt ? 'back-receipt' : ui.tab === 'ride' ? 'active' : 'account';
    return heading('Help centre', 'Contact yamu.taxi', back) +
      '<section class="page-body"><p class="support-copy">Send a sample message to the dispatch dashboard. Use fictional details.</p>' +
      '<form class="stack" id="support-form"><label class="field-label">How can we help?' +
      '<textarea class="field" name="subject" rows="4" maxlength="160" required placeholder="I left an umbrella in the taxi.">' + escaped(ui.supportDraft) + '</textarea></label>' +
      '<button type="submit" class="primary block">Send demo request</button></form></section>';
  }

  function render(preserveScroll = false) {
    const data = Y.read();
    const trip = Y.current(data);
    if (tracking) {
      app.innerHTML = '<div class="phone-scroll">' + track(data) + '</div>';
      Y.refreshLive();
      return;
    }
    const signedIn = Boolean(auth.session());
    document.querySelector('.studio-aside [data-act="reset"]').hidden = !signedIn;
    if (!signedIn) {
      document.getElementById('guide-state').textContent = 'Sign in to get started';
      document.getElementById('guide-copy').textContent = 'Choose Amaya’s demo account, then use the sample verification code.';
      auth.show(app);
      return;
    }
    if (trip && ui.view === 'scheduled' && ui.receipt === trip.id) {
      ui.receipt = '';
      ui.view = 'active';
    }
    if (ui.lastActive && !trip && !ui.receipt && data.trips.some((item) => item.id === ui.lastActive)) {
      ui.receipt = ui.lastActive;
      if (ui.tab === 'ride' && ['home', 'active', 'cancel', 'chat', 'safety'].includes(ui.view)) ui.view = 'receipt';
    }
    ui.lastActive = trip?.id || '';
    const history = data.trips.find((item) => item.id === ui.receipt);
    const scroll = app.querySelector('.phone-scroll')?.scrollTop || 0;
    let body;
    if (ui.view === 'support') body = support();
    else if (ui.view === 'scheduled' && history && history.status !== 'scheduled' && !Y.active.includes(history.status)) body = receipt(history, data);
    else if (ui.view === 'scheduled' && history?.status === 'scheduled') body = scheduled(history);
    else if (ui.view === 'receipt' && history) body = receipt(history, data);
    else if (ui.tab === 'activity') body = activity(data);
    else if (ui.tab === 'account') body = account();
    else if (ui.view === 'chat' && trip?.driverId) body = chat(trip);
    else if (ui.view === 'safety' && trip?.driverId) body = safety(trip);
    else if (trip) body = tripScreen(trip, data);
    else if (ui.view === 'destination') body = destination();
    else if (ui.view === 'quote' && ui.drop) body = quote(data);
    else if (ui.view === 'options' && ui.drop) body = options(data);
    else body = home();

    const alert = ui.notice ? '<div class="notice' + (ui.error ? ' error' : '') + '" role="' + (ui.error ? 'alert' : 'status') + '">' + escaped(ui.notice) + '</div>' : '';
    app.innerHTML = '<div class="phone-scroll">' + alert + body + '</div><nav class="phone-nav" aria-label="Rider navigation">' +
      [['ride', 'home', 'Ride'], ['activity', 'clock', 'Activity'], ['account', 'user', 'Account']].map(([tab, glyph, label]) =>
        '<button type="button" data-act="tab" data-id="' + tab + '"' + (ui.tab === tab ? ' aria-current="page"' : '') +
        '>' + icon(glyph, 18) + label + '</button>').join('') + '</nav>';
    if (preserveScroll) app.querySelector('.phone-scroll').scrollTop = scroll;
    Y.refreshLive();
    document.getElementById('guide-state').textContent = trip ? Y.statuses[trip.status] : 'Ready to book';
    document.getElementById('guide-copy').textContent = trip ?
      'Open Driver to accept automatic offers, or use Demo controls on the ride screen.' :
      'The illustrated map, locations, fares and people are sample data.';
  }

  function feedback(message, error = false) {
    ui.notice = message;
    ui.error = error;
    render();
  }

  function show(view, tab = ui.tab) {
    ui.view = view;
    ui.tab = tab;
    render();
  }

  document.addEventListener('click', (event) => {
    const control = event.target.closest('[data-act]');
    if (!control || tracking || !auth.session()) return;
    const { act, id } = control.dataset;
    const data = Y.read();
    const trip = Y.current(data);
    ui.notice = '';
    ui.error = false;
    let error;
    switch (act) {
      case 'tab':
        ui.receipt = '';
        show('home', id);
        return;
      case 'home':
        ui.receipt = '';
        ui.drop = '';
        ui.stop = '';
        ui.note = '';
        ui.scheduledAt = 0;
        show('home', 'ride');
        return;
      case 'locate':
        ui.pickup = 'badulla';
        if (ui.stop === ui.pickup) ui.stop = '';
        feedback('Pickup set to Badulla Railway Station.');
        return;
      case 'destination':
        ui.field = 'drop';
        ui.query = '';
        show('destination', 'ride');
        app.querySelector('#place-search').focus();
        return;
      case 'quick-drop':
        ui.drop = id;
        if (ui.stop === id) ui.stop = '';
        if (ui.pickup === id) {
          ui.field = 'pickup';
          show('destination', 'ride');
        } else show('quote', 'ride');
        return;
      case 'field':
        ui.field = id;
        ui.query = '';
        show('destination', 'ride');
        app.querySelector('#place-search').focus();
        return;
      case 'select-place':
        ui[ui.field] = id;
        ui.query = '';
        if (ui.drop) show('quote', 'ride');
        else {
          ui.field = 'drop';
          show('destination', 'ride');
          app.querySelector('#place-search').focus();
        }
        return;
      case 'quote':
        show('quote', 'ride');
        return;
      case 'options':
        show('options', 'ride');
        return;
      case 'request': {
        const later = Boolean(ui.scheduledAt);
        ui.receipt = later ? 'Y-' + data.next : '';
        ui.view = later ? 'scheduled' : 'active';
        error = Y.request(ui.pickup, ui.drop, { stop: ui.stop, note: ui.note, scheduledAt: ui.scheduledAt, quotedAmount: Number(control.dataset.fare) });
        if (error) { ui.receipt = ''; ui.view = 'quote'; feedback(error, true); }
        return;
      }
      case 'retry': {
        const previous = data.trips.find((item) => item.id === ui.receipt);
        if (!previous) return;
        Object.assign(ui, { pickup: previous.pickup, drop: previous.drop, stop: previous.stop || '', note: previous.note || '',
          scheduledAt: 0, receipt: '' });
        show('quote', 'ride');
        return;
      }
      case 'simulate':
        if (trip) error = Y.simulate(trip);
        break;
      case 'expire':
        if (trip) error = Y.transition(trip.id, 'expire', 'No driver was available for this demo request.');
        break;
      case 'open-trip':
        if (trip?.id === id) {
          ui.receipt = '';
          show('active', 'ride');
        } else if (data.trips.some((item) => item.id === id && item.status === 'scheduled')) {
          ui.receipt = id;
          show('scheduled', 'ride');
        } else {
          ui.receipt = id;
          show('receipt', 'activity');
        }
        return;
      case 'release-scheduled': {
        const id = ui.receipt;
        ui.view = 'active';
        ui.receipt = '';
        error = Y.releaseScheduled(id);
        if (error) { ui.receipt = id; ui.view = 'scheduled'; feedback(error, true); }
        return;
      }
      case 'cancel-scheduled':
        if (!window.confirm('Cancel this scheduled demo taxi?')) return;
        error = Y.transition(ui.receipt, 'cancel', 'Rider cancelled the scheduled pickup.');
        break;
      case 'rate':
        error = Y.rating(ui.receipt, Number(id));
        feedback(error || 'Thanks for rating your ride.', Boolean(error));
        return;
      case 'support':
      case 'safety':
      case 'chat':
        show(act);
        return;
      case 'copy-link': {
        const field = app.querySelector('#tracking-link');
        field.select();
        navigator.clipboard?.writeText(field.value).then(() => feedback('Trip link copied.'), () => {});
        return;
      }
      case 'back-receipt':
        show('receipt');
        return;
      case 'activity':
      case 'account':
        ui.receipt = '';
        show('home', act);
        return;
      case 'active':
      case 'cancel':
        show(act, 'ride');
        return;
      case 'sign-out':
        Object.assign(ui, initialUI);
        auth.signOut();
        return;
      case 'reset':
        if (!window.confirm('Reset sample trips, driver state and support cases for this demo?')) return;
        Object.assign(ui, initialUI);
        Y.reset();
        return;
      default:
        return;
    }
    if (error) feedback(error, true);
  });

  app.addEventListener('input', (event) => {
    if (event.target.name === 'message') ui.draft = event.target.value;
    if (event.target.name === 'subject') {
      if (event.target.closest('#safety-form')) ui.safetyDraft = event.target.value;
      else ui.supportDraft = event.target.value;
    }
    if (event.target.id !== 'place-search') return;
    ui.query = event.target.value;
    document.getElementById('place-results').innerHTML = searchResults();
  });

  app.addEventListener('submit', (event) => {
    event.preventDefault();
    if (tracking || !auth.session()) return;
    const values = new FormData(event.target);
    const trip = Y.current(Y.read());
    ui.notice = '';
    ui.error = false;
    switch (event.target.id) {
      case 'cancel-form': {
        if (!trip) return;
        const error = Y.transition(trip.id, 'cancel', values.get('reason'));
        if (error) feedback(error, true);
        break;
      }
      case 'options-form': {
        const time = values.get('schedule');
        const scheduledAt = time ? Date.parse(time + ':00+05:30') : 0;
        if (time && (!Number.isFinite(scheduledAt) || scheduledAt <= Date.now())) {
          feedback('Choose a pickup time in the future.', true);
        } else {
          Object.assign(ui, { scheduledAt, note: String(values.get('note')).trim(), stop: values.get('stop') || '' });
          show('quote', 'ride');
        }
        break;
      }
      case 'chat-form': {
        if (!trip) return;
        const error = Y.message(trip.id, 'rider', String(values.get('message')));
        if (!error) ui.draft = '';
        feedback(error || '', Boolean(error));
        break;
      }
      case 'safety-form': {
        if (!trip) return;
        const error = Y.addCase(String(values.get('subject')), trip.id, 'safety');
        if (!error) ui.safetyDraft = '';
        feedback(error || 'Safety alert recorded in demo dispatch.', Boolean(error));
        break;
      }
      case 'support-form': {
        const error = Y.addCase(values.get('subject'), ui.receipt || trip?.id || '');
        if (!error) {
          ui.supportDraft = '';
          ui.view = ui.receipt ? 'receipt' : 'home';
        }
        feedback(error || 'Your demo support request was recorded.', Boolean(error));
        break;
      }
    }
  });

  window.addEventListener('yamu-update', () => {
    const focused = document.activeElement;
    const restoreSearch = focused?.id === 'place-search';
    const restoreMessage = focused?.name === 'message';
    const restoreSubject = focused?.name === 'subject';
    const controlsOpen = app.querySelector('.demo-controls')?.open;
    render(true);
    if (restoreSearch) app.querySelector('#place-search')?.focus();
    if (restoreMessage) app.querySelector('[name="message"]')?.focus();
    if (restoreSubject) app.querySelector('[name="subject"]')?.focus();
    if (controlsOpen && app.querySelector('.demo-controls')) app.querySelector('.demo-controls').open = true;
  });
  render();
})();
