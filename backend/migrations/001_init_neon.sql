-- CrimeSafe AI PostgreSQL Schema & Verified Precinct Seed (Neon Postgres 18)
-- Generated deterministically from backend/app_pkg/models.py and seed_data.py.
-- Safe to re-run (idempotent). RLS intentionally left OFF on public tables for Neon Realtime.

CREATE TABLE IF NOT EXISTS admin_users (
	id SERIAL NOT NULL, 
	username VARCHAR(80) NOT NULL, 
	password_hash VARCHAR(300) NOT NULL, 
	role VARCHAR(30) NOT NULL, 
	is_active BOOLEAN NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	last_login_at TIMESTAMP WITH TIME ZONE, 
	PRIMARY KEY (id)
);
CREATE UNIQUE INDEX IF NOT EXISTS ix_admin_users_username ON admin_users (username);

CREATE TABLE IF NOT EXISTS alert_throttles (
	id SERIAL NOT NULL, 
	user_ref VARCHAR(100) NOT NULL, 
	geofence_id VARCHAR(100) NOT NULL, 
	alerted_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id)
);
CREATE INDEX IF NOT EXISTS idx_alert_throttle_key ON alert_throttles (user_ref, geofence_id);
CREATE INDEX IF NOT EXISTS ix_alert_throttles_alerted_at ON alert_throttles (alerted_at);

CREATE TABLE IF NOT EXISTS audit_logs (
	id SERIAL NOT NULL, 
	actor VARCHAR(100) NOT NULL, 
	action VARCHAR(100) NOT NULL, 
	resource VARCHAR(150) NOT NULL, 
	details TEXT NOT NULL, 
	ip_address VARCHAR(64), 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id)
);
CREATE INDEX IF NOT EXISTS ix_audit_logs_action ON audit_logs (action);
CREATE INDEX IF NOT EXISTS ix_audit_logs_actor ON audit_logs (actor);
CREATE INDEX IF NOT EXISTS ix_audit_logs_created_at ON audit_logs (created_at);

CREATE TABLE IF NOT EXISTS incident_reports (
	id SERIAL NOT NULL, 
	latitude FLOAT NOT NULL, 
	longitude FLOAT NOT NULL, 
	incident_type VARCHAR(100) NOT NULL, 
	description TEXT NOT NULL, 
	severity VARCHAR(20) NOT NULL, 
	city VARCHAR(100), 
	locality VARCHAR(150), 
	status VARCHAR(20) NOT NULL, 
	verified BOOLEAN NOT NULL, 
	reporter_tag VARCHAR(64) NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	reviewed_at TIMESTAMP WITH TIME ZONE, 
	reviewed_by VARCHAR(100), 
	PRIMARY KEY (id)
);
CREATE INDEX IF NOT EXISTS idx_incident_reports_coords ON incident_reports (latitude, longitude);
CREATE INDEX IF NOT EXISTS idx_incident_reports_status_ts ON incident_reports (status, created_at);
CREATE INDEX IF NOT EXISTS ix_incident_reports_created_at ON incident_reports (created_at);
CREATE INDEX IF NOT EXISTS ix_incident_reports_incident_type ON incident_reports (incident_type);
CREATE INDEX IF NOT EXISTS ix_incident_reports_severity ON incident_reports (severity);
CREATE INDEX IF NOT EXISTS ix_incident_reports_status ON incident_reports (status);

CREATE TABLE IF NOT EXISTS police_stations (
	id SERIAL NOT NULL, 
	name VARCHAR(200) NOT NULL, 
	city VARCHAR(100) NOT NULL, 
	latitude FLOAT NOT NULL, 
	longitude FLOAT NOT NULL, 
	address VARCHAR(400) NOT NULL, 
	phone VARCHAR(50) NOT NULL, 
	cug_mobile VARCHAR(50), 
	officer_in_charge VARCHAR(150), 
	total_officers INTEGER NOT NULL, 
	rating FLOAT NOT NULL, 
	open_now BOOLEAN NOT NULL, 
	facilities JSON NOT NULL, 
	PRIMARY KEY (id), 
	UNIQUE (name)
);
CREATE INDEX IF NOT EXISTS ix_police_stations_city ON police_stations (city);

CREATE TABLE IF NOT EXISTS prediction_history (
	id SERIAL NOT NULL, 
	client_id VARCHAR(80) NOT NULL, 
	latitude FLOAT NOT NULL, 
	longitude FLOAT NOT NULL, 
	locality VARCHAR(150), 
	city VARCHAR(100), 
	state VARCHAR(100), 
	probability FLOAT NOT NULL, 
	risk_level VARCHAR(40) NOT NULL, 
	data_coverage VARCHAR(20) NOT NULL, 
	is_sufficient BOOLEAN NOT NULL, 
	hour INTEGER NOT NULL, 
	day_of_week INTEGER NOT NULL, 
	month INTEGER NOT NULL, 
	crimes_1km INTEGER NOT NULL, 
	crimes_5km INTEGER NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id)
);
CREATE INDEX IF NOT EXISTS idx_prediction_history_client_ts ON prediction_history (client_id, created_at);
CREATE INDEX IF NOT EXISTS ix_prediction_history_city ON prediction_history (city);
CREATE INDEX IF NOT EXISTS ix_prediction_history_client_id ON prediction_history (client_id);
CREATE INDEX IF NOT EXISTS ix_prediction_history_created_at ON prediction_history (created_at);

CREATE TABLE IF NOT EXISTS saved_locations (
	id SERIAL NOT NULL, 
	client_id VARCHAR(80) NOT NULL, 
	label VARCHAR(120) NOT NULL, 
	latitude FLOAT NOT NULL, 
	longitude FLOAT NOT NULL, 
	city VARCHAR(100), 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id)
);
CREATE INDEX IF NOT EXISTS ix_saved_locations_client_id ON saved_locations (client_id);

CREATE TABLE IF NOT EXISTS sos_alerts (
	id SERIAL NOT NULL, 
	latitude FLOAT NOT NULL, 
	longitude FLOAT NOT NULL, 
	accuracy_m FLOAT, 
	user_ref VARCHAR(80) NOT NULL, 
	status VARCHAR(20) NOT NULL, 
	note VARCHAR(300) NOT NULL, 
	responders_notified INTEGER NOT NULL, 
	nearest_station_name VARCHAR(200), 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	resolved_at TIMESTAMP WITH TIME ZONE, 
	resolved_by VARCHAR(100), 
	PRIMARY KEY (id)
);
CREATE INDEX IF NOT EXISTS idx_sos_alerts_status_ts ON sos_alerts (status, created_at);
CREATE INDEX IF NOT EXISTS ix_sos_alerts_created_at ON sos_alerts (created_at);
CREATE INDEX IF NOT EXISTS ix_sos_alerts_status ON sos_alerts (status);

CREATE TABLE IF NOT EXISTS uploaded_datasets (
	id SERIAL NOT NULL, 
	filename VARCHAR(255) NOT NULL, 
	original_name VARCHAR(255) NOT NULL, 
	rows_detected INTEGER NOT NULL, 
	columns JSON NOT NULL, 
	cities_detected INTEGER NOT NULL, 
	size_bytes INTEGER NOT NULL, 
	uploaded_by VARCHAR(100) NOT NULL, 
	validation_status VARCHAR(40) NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id)
);
CREATE INDEX IF NOT EXISTS ix_uploaded_datasets_created_at ON uploaded_datasets (created_at);

CREATE TABLE IF NOT EXISTS admin_sessions (
	id SERIAL NOT NULL, 
	user_id INTEGER NOT NULL, 
	token_hash VARCHAR(128) NOT NULL, 
	expires_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	ip_address VARCHAR(64), 
	PRIMARY KEY (id), 
	FOREIGN KEY(user_id) REFERENCES admin_users (id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ix_admin_sessions_expires_at ON admin_sessions (expires_at);
CREATE UNIQUE INDEX IF NOT EXISTS ix_admin_sessions_token_hash ON admin_sessions (token_hash);

-- Seed verified Indian police stations (idempotent)
INSERT INTO police_stations (name, city, latitude, longitude, address, phone, cug_mobile, officer_in_charge, total_officers, rating, open_now, facilities) VALUES ('Connaught Place Police Station', 'Delhi', 28.6315, 77.2167, 'Parliament Street, Connaught Place, New Delhi - 110001', '011-23747100', '+91-8750870525', 'Inspector Rajesh Kumar (SHO)', 45, 4.2, TRUE, '["24/7 Emergency", "Women Cell", "Cybercrime Unit", "Parking Available"]'::json) ON CONFLICT (name) DO NOTHING;
INSERT INTO police_stations (name, city, latitude, longitude, address, phone, cug_mobile, officer_in_charge, total_officers, rating, open_now, facilities) VALUES ('Rajinder Nagar Police Station', 'Delhi', 28.6358, 77.1886, 'Rajinder Nagar, New Delhi - 110060', '011-25735012', '+91-8750870431', 'Inspector Priya Sharma (SHO)', 38, 4.0, TRUE, '["24/7 Emergency", "Women Safety", "Traffic Help", "First Aid"]'::json) ON CONFLICT (name) DO NOTHING;
INSERT INTO police_stations (name, city, latitude, longitude, address, phone, cug_mobile, officer_in_charge, total_officers, rating, open_now, facilities) VALUES ('Karol Bagh Police Station', 'Delhi', 28.6515, 77.1918, 'Karol Bagh, New Delhi - 110005', '011-25786639', '+91-8750870430', 'Inspector Amit Singh (SHO)', 42, 3.9, TRUE, '["24/7 Emergency", "Lost & Found", "Tourist Help", "Medical Aid"]'::json) ON CONFLICT (name) DO NOTHING;
INSERT INTO police_stations (name, city, latitude, longitude, address, phone, cug_mobile, officer_in_charge, total_officers, rating, open_now, facilities) VALUES ('Colaba Police Station', 'Mumbai', 18.9067, 72.8147, 'Colaba Causeway, Mumbai - 400001', '022-22043702', '+91-22-22856817', 'Inspector Vikram Patil', 50, 4.1, TRUE, '["24/7 Emergency", "Tourist Police", "Women Cell", "Ambulance"]'::json) ON CONFLICT (name) DO NOTHING;
INSERT INTO police_stations (name, city, latitude, longitude, address, phone, cug_mobile, officer_in_charge, total_officers, rating, open_now, facilities) VALUES ('Bandra Police Station', 'Mumbai', 19.0596, 72.8295, 'Bandra West, Mumbai - 400050', '022-26423122', '+91-22-26513716', 'Inspector Sunita Desai', 48, 4.3, TRUE, '["24/7 Emergency", "Cybercrime Cell", "Senior Citizen Help", "Parking"]'::json) ON CONFLICT (name) DO NOTHING;
INSERT INTO police_stations (name, city, latitude, longitude, address, phone, cug_mobile, officer_in_charge, total_officers, rating, open_now, facilities) VALUES ('Cubbon Park Police Station', 'Bangalore', 12.9784, 77.5922, 'Cubbon Park, Bangalore - 560001', '080-22942591', '080-22942087', 'Inspector Suresh Reddy', 40, 4.0, TRUE, '["24/7 Emergency", "Women Safety", "IT Crime", "Medical Support"]'::json) ON CONFLICT (name) DO NOTHING;
INSERT INTO police_stations (name, city, latitude, longitude, address, phone, cug_mobile, officer_in_charge, total_officers, rating, open_now, facilities) VALUES ('Clement Town Police Station', 'Dehradun', 30.2606, 78.0127, 'Clement Town, Near Graphic Era University, Dehradun - 248002', '0135-2716221', '+91-9411112812', 'Inspector Deepak Rawat (SHO)', 40, 4.2, TRUE, '["24/7 Emergency", "Student Safety", "Women Cell", "Parking Available", "Cybercrime Help"]'::json) ON CONFLICT (name) DO NOTHING;
INSERT INTO police_stations (name, city, latitude, longitude, address, phone, cug_mobile, officer_in_charge, total_officers, rating, open_now, facilities) VALUES ('Patel Nagar Police Station', 'Dehradun', 30.3015, 78.0185, 'Saharanpur Road, Patel Nagar, Dehradun - 248001', '0135-2716219', '+91-9411112825', 'Inspector Arvind Semwal (SHO)', 36, 4.0, TRUE, '["24/7 Emergency", "Highway Patrol", "Women Help Desk"]'::json) ON CONFLICT (name) DO NOTHING;
INSERT INTO police_stations (name, city, latitude, longitude, address, phone, cug_mobile, officer_in_charge, total_officers, rating, open_now, facilities) VALUES ('Nehru Colony Police Station', 'Dehradun', 30.2985, 78.056, 'Dharampur, Nehru Colony, Dehradun - 248001', '0135-2673117', '+91-9411112991', 'Inspector Sunil Kandari (SHO)', 32, 4.0, TRUE, '["24/7 Emergency", "Senior Citizen Support", "Cyber Help"]'::json) ON CONFLICT (name) DO NOTHING;
INSERT INTO police_stations (name, city, latitude, longitude, address, phone, cug_mobile, officer_in_charge, total_officers, rating, open_now, facilities) VALUES ('Clock Tower Police Station (Kotwali)', 'Dehradun', 30.3216, 78.0386, 'Paltan Bazaar, Clock Tower, Dehradun - 248001', '0135-2716216', '+91-9411112809', 'Inspector Ravi Chauhan (SHO)', 38, 4.0, TRUE, '["24/7 Emergency", "Market Safety", "Women Safety", "Parking Available"]'::json) ON CONFLICT (name) DO NOTHING;
INSERT INTO police_stations (name, city, latitude, longitude, address, phone, cug_mobile, officer_in_charge, total_officers, rating, open_now, facilities) VALUES ('Vasant Vihar Police Station', 'Dehradun', 30.3298, 78.0051, 'Anurag Chowk, Vasant Vihar, Dehradun - 248006', '0135-2764934', '+91-9411112824', 'Inspector Naresh Kumar (SHO)', 33, 4.2, TRUE, '["24/7 Emergency", "Residential Patrol", "Women Cell"]'::json) ON CONFLICT (name) DO NOTHING;
INSERT INTO police_stations (name, city, latitude, longitude, address, phone, cug_mobile, officer_in_charge, total_officers, rating, open_now, facilities) VALUES ('Dehradun City Police Station (Kotwali Nagar)', 'Dehradun', 30.3255, 78.0436, 'Gandhi Road, Dehradun - 248001', '0135-2716216', '+91-9411112809', 'Inspector Manoj Bisht (SHO)', 35, 4.1, TRUE, '["24/7 Emergency", "Tourist Help", "Women Cell", "First Aid"]'::json) ON CONFLICT (name) DO NOTHING;
INSERT INTO police_stations (name, city, latitude, longitude, address, phone, cug_mobile, officer_in_charge, total_officers, rating, open_now, facilities) VALUES ('Rajpur Road Police Station', 'Dehradun', 30.3399, 78.0507, 'Rajpur Road, Dehradun - 248009', '0135-2716224', '+91-9411112811', 'Inspector Kavita Negi (SHO)', 32, 3.8, TRUE, '["24/7 Emergency", "Traffic Assistance", "Lost & Found", "Medical Aid"]'::json) ON CONFLICT (name) DO NOTHING;
INSERT INTO police_stations (name, city, latitude, longitude, address, phone, cug_mobile, officer_in_charge, total_officers, rating, open_now, facilities) VALUES ('Garhi Cantt Police Station', 'Dehradun', 30.3442, 78.021, 'Garhi Cantt, Near IMA, Dehradun - 248003', '0135-2716235', '+91-9411112810', 'Inspector Vikram Thapa (SHO)', 38, 4.1, TRUE, '["24/7 Emergency", "Defense Liaison", "First Aid"]'::json) ON CONFLICT (name) DO NOTHING;
INSERT INTO police_stations (name, city, latitude, longitude, address, phone, cug_mobile, officer_in_charge, total_officers, rating, open_now, facilities) VALUES ('Dalanwala Police Station', 'Dehradun', 30.3228, 78.0562, 'EC Road, Dalanwala, Dehradun - 248001', '0135-2716218', '+91-9411112814', 'Inspector Anjali Uniyal (SHO)', 34, 4.3, TRUE, '["24/7 Emergency", "Women & Child Safety", "Lost Property"]'::json) ON CONFLICT (name) DO NOTHING;
INSERT INTO police_stations (name, city, latitude, longitude, address, phone, cug_mobile, officer_in_charge, total_officers, rating, open_now, facilities) VALUES ('Prem Nagar Police Station', 'Dehradun', 30.3338, 77.9628, 'Chakrata Road, Prem Nagar, Dehradun - 248007', '0135-2770033', '+91-9411112188', 'Inspector Sanjay Joshi (SHO)', 35, 3.9, TRUE, '["24/7 Emergency", "Student Help Desk", "Traffic Control"]'::json) ON CONFLICT (name) DO NOTHING;
INSERT INTO police_stations (name, city, latitude, longitude, address, phone, cug_mobile, officer_in_charge, total_officers, rating, open_now, facilities) VALUES ('Raipur Police Station', 'Dehradun', 30.3121, 78.0924, 'Raipur Road, Near Ordnance Factory, Dehradun - 248008', '0135-2785525', '+91-9411112823', 'Inspector Rekha Panwar (SHO)', 30, 4.0, TRUE, '["24/7 Emergency", "Industrial Safety", "Women Cell"]'::json) ON CONFLICT (name) DO NOTHING;
