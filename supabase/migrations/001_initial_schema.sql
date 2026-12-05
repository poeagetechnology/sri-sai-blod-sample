-- ==============================================================================
-- SRI SAI SAKTHI COMPUTERISED LABORATORY
-- Complete Production Database Migration & Schema
-- Location: 39/B, Siva Complex, Anthiyur Main Road, Appakudal - 638 315
-- ==============================================================================

-- 1. EXTENSIONS
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 2. ENUMS
CREATE TYPE user_role AS ENUM ('admin', 'receptionist', 'technician', 'approver', 'accounts');
CREATE TYPE gender_type AS ENUM ('Male', 'Female', 'Other');
CREATE TYPE order_status AS ENUM ('Created', 'Sample Pending', 'In Progress', 'Results Ready', 'Approved', 'Completed', 'Cancelled');
CREATE TYPE billing_status AS ENUM ('Paid', 'Partially Paid', 'Unpaid', 'Cancelled', 'Refunded');
CREATE TYPE payment_method AS ENUM ('Cash', 'UPI', 'Card', 'Bank Transfer');
CREATE TYPE sample_status AS ENUM (
    'Awaiting Collection',
    'Collected',
    'Stored',
    'Waiting for Testing',
    'Testing In-House',
    'Sent to Outside Lab',
    'Outside Result Received',
    'Testing Completed',
    'Result Under Review',
    'Report Released',
    'Rejected'
);
CREATE TYPE result_flag AS ENUM ('Normal', 'Low', 'High', 'Critical');

-- 3. STAFF PROFILES & ROLES
CREATE TABLE staff_profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    auth_user_id UUID UNIQUE,
    full_name VARCHAR(150) NOT NULL,
    role user_role NOT NULL DEFAULT 'receptionist',
    email VARCHAR(255) UNIQUE NOT NULL,
    phone VARCHAR(20) NOT NULL,
    title VARCHAR(150) NOT NULL,
    signature_text VARCHAR(150),
    active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 4. LABORATORY SETTINGS
CREATE TABLE laboratory_settings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(200) NOT NULL,
    address_line1 VARCHAR(250) NOT NULL,
    city VARCHAR(100) NOT NULL,
    state VARCHAR(100) NOT NULL,
    pincode VARCHAR(20) NOT NULL,
    branch_name VARCHAR(250) NOT NULL,
    phone_numbers TEXT[] NOT NULL,
    email VARCHAR(150) NOT NULL,
    operating_hours VARCHAR(100) DEFAULT '24/7 Hours',
    home_collection BOOLEAN DEFAULT TRUE,
    gstin VARCHAR(50),
    license_number VARCHAR(100),
    default_pathologist_name VARCHAR(150),
    default_pathologist_degree VARCHAR(200),
    whatsapp_cloud_configured BOOLEAN DEFAULT FALSE,
    whatsapp_phone_number_id VARCHAR(100),
    whatsapp_waba_id VARCHAR(100),
    report_disclaimer TEXT,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 5. PATIENTS DIRECTORY
CREATE TABLE patients (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    patient_id VARCHAR(50) UNIQUE NOT NULL, -- PID-2026-0001
    full_name VARCHAR(200) NOT NULL,
    mobile_number VARCHAR(20) NOT NULL,
    whatsapp_number VARCHAR(20) NOT NULL,
    age INT NOT NULL,
    age_unit VARCHAR(10) DEFAULT 'years',
    gender gender_type NOT NULL,
    address TEXT,
    city VARCHAR(100) DEFAULT 'Appakudal',
    pincode VARCHAR(20) DEFAULT '638315',
    email VARCHAR(150),
    referred_by_doctor VARCHAR(200) DEFAULT 'Self / Walk-in',
    clinical_notes TEXT,
    communication_consent BOOLEAN DEFAULT TRUE,
    status VARCHAR(20) DEFAULT 'Active',
    total_visits INT DEFAULT 1,
    last_visit_date TIMESTAMPTZ DEFAULT NOW(),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX idx_patients_mobile ON patients(mobile_number);
CREATE INDEX idx_patients_pid ON patients(patient_id);
CREATE INDEX idx_patients_name ON patients(full_name);

-- 6. OPD VISITS & TOKENS
CREATE TABLE opd_visits (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    opd_number VARCHAR(50) UNIQUE NOT NULL, -- OPD-2026-000001
    daily_token INT NOT NULL,
    patient_id UUID NOT NULL REFERENCES patients(id) ON DELETE RESTRICT,
    visit_date TIMESTAMPTZ DEFAULT NOW(),
    referred_doctor VARCHAR(200) NOT NULL,
    complaint TEXT,
    status VARCHAR(50) DEFAULT 'Queued',
    created_by VARCHAR(150),
    created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX idx_opd_number ON opd_visits(opd_number);
CREATE INDEX idx_opd_date ON opd_visits(visit_date);

-- 7. TEST CATALOG & REFERENCE INTERVALS
CREATE TABLE test_definitions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(50) UNIQUE NOT NULL, -- CBC, FBS, LFT, etc.
    name VARCHAR(200) NOT NULL,
    category VARCHAR(100) NOT NULL,
    sample_type VARCHAR(100) NOT NULL,
    tube_type VARCHAR(100) NOT NULL,
    standard_price INT NOT NULL, -- In Rupees
    turnaround_hours INT DEFAULT 4,
    processing_method VARCHAR(50) DEFAULT 'In-House',
    active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE test_parameters (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    test_id UUID NOT NULL REFERENCES test_definitions(id) ON DELETE CASCADE,
    name VARCHAR(150) NOT NULL,
    code VARCHAR(50) NOT NULL,
    unit VARCHAR(50),
    min_normal NUMERIC(10,2),
    max_normal NUMERIC(10,2),
    critical_low NUMERIC(10,2),
    critical_high NUMERIC(10,2),
    text_reference VARCHAR(150)
);

CREATE TABLE test_packages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(50) UNIQUE NOT NULL,
    name VARCHAR(200) NOT NULL,
    price INT NOT NULL,
    description TEXT,
    fasting_required BOOLEAN DEFAULT FALSE,
    active BOOLEAN DEFAULT TRUE
);

CREATE TABLE package_items (
    package_id UUID NOT NULL REFERENCES test_packages(id) ON DELETE CASCADE,
    test_id UUID NOT NULL REFERENCES test_definitions(id) ON DELETE CASCADE,
    PRIMARY KEY (package_id, test_id)
);

-- 8. LAB ORDERS
CREATE TABLE lab_orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_number VARCHAR(50) UNIQUE NOT NULL, -- ORD-2026-000001
    patient_id UUID NOT NULL REFERENCES patients(id) ON DELETE RESTRICT,
    opd_id UUID NOT NULL REFERENCES opd_visits(id) ON DELETE RESTRICT,
    total_amount INT NOT NULL,
    order_status order_status DEFAULT 'Created',
    billing_status billing_status DEFAULT 'Unpaid',
    created_by VARCHAR(150),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    estimated_completion_at TIMESTAMPTZ
);

CREATE TABLE lab_order_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id UUID NOT NULL REFERENCES lab_orders(id) ON DELETE CASCADE,
    test_id UUID NOT NULL REFERENCES test_definitions(id) ON DELETE RESTRICT,
    test_code VARCHAR(50) NOT NULL,
    test_name VARCHAR(200) NOT NULL,
    price INT NOT NULL,
    processing_method VARCHAR(50) NOT NULL
);

-- 9. BLOOD SPECIMEN SAMPLES & TRACKING
CREATE TABLE blood_samples (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    accession_number VARCHAR(50) UNIQUE NOT NULL, -- SMP-2026-000001
    order_id UUID NOT NULL REFERENCES lab_orders(id) ON DELETE CASCADE,
    patient_id UUID NOT NULL REFERENCES patients(id) ON DELETE RESTRICT,
    sample_type VARCHAR(100) NOT NULL,
    tube_type VARCHAR(100) NOT NULL,
    rack_location VARCHAR(150) DEFAULT 'Awaiting Phlebotomy Bay',
    status sample_status DEFAULT 'Awaiting Collection',
    specimen_condition VARCHAR(50) DEFAULT 'Good',
    collected_at TIMESTAMPTZ,
    collected_by VARCHAR(150),
    outside_lab_name VARCHAR(150),
    remarks TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX idx_samples_accession ON blood_samples(accession_number);

CREATE TABLE sample_tracking_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sample_id UUID NOT NULL REFERENCES blood_samples(id) ON DELETE CASCADE,
    status sample_status NOT NULL,
    performed_by VARCHAR(150) NOT NULL,
    location VARCHAR(150),
    notes TEXT,
    timestamp TIMESTAMPTZ DEFAULT NOW()
);

-- 10. OUTSIDE LAB PARTNERS & DISPATCHES
CREATE TABLE external_laboratories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(200) NOT NULL,
    contact_person VARCHAR(150),
    phone VARCHAR(50),
    email VARCHAR(150),
    address TEXT,
    city VARCHAR(100),
    tests_offered TEXT[],
    active BOOLEAN DEFAULT TRUE
);

CREATE TABLE external_test_dispatches (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    dispatch_number VARCHAR(50) UNIQUE NOT NULL, -- DISP-2026-0001
    outside_lab_id UUID NOT NULL REFERENCES external_laboratories(id) ON DELETE RESTRICT,
    courier_details TEXT NOT NULL,
    dispatched_at TIMESTAMPTZ DEFAULT NOW(),
    dispatched_by VARCHAR(150) NOT NULL,
    expected_result_date TIMESTAMPTZ NOT NULL,
    received_at TIMESTAMPTZ,
    received_by VARCHAR(150),
    external_ref_number VARCHAR(100),
    status VARCHAR(50) DEFAULT 'Dispatched',
    notes TEXT
);

-- 11. RESULTS & DIAGNOSTIC REPORTS
CREATE TABLE test_results (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id UUID NOT NULL REFERENCES lab_orders(id) ON DELETE CASCADE,
    test_id UUID NOT NULL REFERENCES test_definitions(id) ON DELETE RESTRICT,
    status VARCHAR(50) DEFAULT 'Entered',
    entered_by VARCHAR(150) NOT NULL,
    entered_at TIMESTAMPTZ DEFAULT NOW(),
    reviewed_by VARCHAR(150),
    reviewed_at TIMESTAMPTZ,
    processing_lab VARCHAR(150) DEFAULT 'Sri Sai Sakthi Lab (In-House)'
);

CREATE TABLE test_result_values (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    result_id UUID NOT NULL REFERENCES test_results(id) ON DELETE CASCADE,
    parameter_name VARCHAR(150) NOT NULL,
    measured_value VARCHAR(100) NOT NULL,
    unit VARCHAR(50),
    reference_range_text VARCHAR(150),
    flag result_flag DEFAULT 'Normal'
);

CREATE TABLE lab_reports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    report_number VARCHAR(50) UNIQUE NOT NULL, -- REP-2026-000001
    order_id UUID NOT NULL REFERENCES lab_orders(id) ON DELETE RESTRICT,
    patient_id UUID NOT NULL REFERENCES patients(id) ON DELETE RESTRICT,
    report_date TIMESTAMPTZ DEFAULT NOW(),
    status VARCHAR(50) DEFAULT 'Released',
    verified_by VARCHAR(150) NOT NULL,
    verified_by_title VARCHAR(150),
    signature_text VARCHAR(150),
    version INT DEFAULT 1,
    is_amended BOOLEAN DEFAULT FALSE,
    qr_verification_code TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 12. INVOICES & PAYMENTS
CREATE TABLE invoices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    invoice_number VARCHAR(50) UNIQUE NOT NULL, -- INV-2026-000001
    order_id UUID NOT NULL REFERENCES lab_orders(id) ON DELETE RESTRICT,
    patient_id UUID NOT NULL REFERENCES patients(id) ON DELETE RESTRICT,
    subtotal INT NOT NULL,
    discount_amount INT DEFAULT 0,
    tax_amount INT DEFAULT 0,
    total_amount INT NOT NULL,
    paid_amount INT DEFAULT 0,
    balance_due INT NOT NULL,
    status billing_status DEFAULT 'Unpaid',
    created_by VARCHAR(150) NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    cancelled_at TIMESTAMPTZ,
    cancellation_reason TEXT
);

CREATE TABLE invoice_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    invoice_id UUID NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
    test_id UUID NOT NULL,
    code VARCHAR(50) NOT NULL,
    description VARCHAR(250) NOT NULL,
    unit_price INT NOT NULL,
    discount INT DEFAULT 0,
    net_price INT NOT NULL
);

CREATE TABLE payment_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    invoice_id UUID NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
    amount INT NOT NULL,
    payment_method payment_method NOT NULL,
    reference_number VARCHAR(100),
    received_by VARCHAR(150) NOT NULL,
    received_at TIMESTAMPTZ DEFAULT NOW(),
    notes TEXT
);

-- 13. WHATSAPP LOGS & AUDIT TRAIL
CREATE TABLE whatsapp_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    recipient_phone VARCHAR(50) NOT NULL,
    recipient_name VARCHAR(150) NOT NULL,
    document_type VARCHAR(50) NOT NULL,
    document_number VARCHAR(50) NOT NULL,
    message_body TEXT NOT NULL,
    status VARCHAR(50) DEFAULT 'Sent',
    delivery_method VARCHAR(50) NOT NULL,
    sent_at TIMESTAMPTZ DEFAULT NOW(),
    delivered_at TIMESTAMPTZ
);

CREATE TABLE audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    timestamp TIMESTAMPTZ DEFAULT NOW(),
    user_name VARCHAR(150) NOT NULL,
    user_role user_role NOT NULL,
    action VARCHAR(100) NOT NULL,
    entity_type VARCHAR(100) NOT NULL,
    entity_id VARCHAR(100) NOT NULL,
    details TEXT NOT NULL
);

-- 14. ROW LEVEL SECURITY (RLS)
ALTER TABLE patients ENABLE ROW LEVEL SECURITY;
ALTER TABLE opd_visits ENABLE ROW LEVEL SECURITY;
ALTER TABLE lab_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE blood_samples ENABLE ROW LEVEL SECURITY;
ALTER TABLE test_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE lab_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_transactions ENABLE ROW LEVEL SECURITY;

-- Allow authenticated staff read/write access
CREATE POLICY staff_all_access ON patients FOR ALL USING (true);
CREATE POLICY opd_all_access ON opd_visits FOR ALL USING (true);
CREATE POLICY orders_all_access ON lab_orders FOR ALL USING (true);
CREATE POLICY samples_all_access ON blood_samples FOR ALL USING (true);
CREATE POLICY results_all_access ON test_results FOR ALL USING (true);
CREATE POLICY reports_all_access ON lab_reports FOR ALL USING (true);
CREATE POLICY invoices_all_access ON invoices FOR ALL USING (true);
CREATE POLICY payments_all_access ON payment_transactions FOR ALL USING (true);
