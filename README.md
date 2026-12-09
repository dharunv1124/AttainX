<div align="center">
  <img src="src/assets/logo.png" alt="AttainX logo" width="220" />
</div>

# AttainX – An Academic Attainment Management System

<p align="center"><strong>Less Manual Work. More Academic Insight.</strong></p>

AttainX supports faculty workflows for academic assessment and Outcome-Based Education (OBE). It organizes class and subject data, exam configuration and marks entry, then calculates and reports Course Outcome (CO), Program Outcome (PO) and Program Specific Outcome (PSO) attainment.

## Table of Contents

- [About the Project](#about-the-project)
- [Key Features](#key-features)
- [Application Workflow](#application-workflow)
- [Technology Stack](#technology-stack)
- [System Architecture](#system-architecture)
- [Project Folder Structure](#project-folder-structure)
- [Installation and Setup](#installation-and-setup)
- [Screenshots](#screenshots)
- [Usage Guide](#usage-guide)
- [Future Enhancements](#future-enhancements)
- [Project Information](#project-information)
- [Acknowledgement](#acknowledgement)
- [License](#license)

## About the Project

OBE assessment requires faculty to organize student cohorts, configure assessments, map questions to course outcomes, record marks and compile attainment evidence. When those tasks are managed manually across spreadsheets, repeated data entry and calculations can make the process time-consuming and harder to keep consistent.

AttainX brings these activities into one application. Faculty can work with batch and class-section records, maintain subject and exam information, enter marks against configured questions, and use the backend calculation engine to produce CO results. A separate Course OBE Analysis view combines assessment attainment inputs with CO-to-PO/PSO mappings and provides downloadable reports.

## Key Features

The features below are based on the current frontend and backend implementation:

- **Academic class selection:** Select a batch, department, year, semester and section. Batch and section records can also be added and managed.
- **Semester selection:** Choose from the configured semester records. The current interface does not provide semester create or edit controls.
- **Section roster:** View the selected section's students and add or edit student records. Rosters can be previewed and imported from CSV or XLSX; archived students can be restored.
- **Subject management:** Add subjects to the selected academic context, archive them, restore archived subjects or permanently remove them.
- **Exam configuration:** Create and edit exams, select exam patterns and dates, set a pass percentage, choose covered COs, and define question numbers, maximum marks and question-to-CO mappings. Custom exam patterns can be saved and reused.
- **Marks entry:** Enter and validate student marks in an exam-specific grid. Marks must be numeric, non-negative and no greater than the question maximum. Saving sends the marks to the backend for persistence and calculation.
- **Exam CO results:** Calculate each student's CO percentage and attained/not-attained result against the exam pass threshold. Exam-level Excel and PDF reports are available.
- **Course CO attainment:** Review or enter course-level attainment inputs. Attainment percentages from configured Internal 1, Internal 2 and Model exams can be retrieved as defaults for the corresponding inputs; saved values are retained.
- **CO-to-PO/PSO mapping:** Enter mapping levels for COs against PO1–PO11 and PSO1–PSO2.
- **PO/PSO attainment:** Calculate mapped PO/PSO values and overall column values from the course's overall CO results.
- **Course reports:** Download Course OBE Analysis reports as Excel or PDF.

## Application Workflow

1. **Select the academic context.** Choose the batch, department, year, semester and section.
2. **Review the roster.** The student management area displays the selected section roster. Add or edit students as needed, or preview and import a CSV/XLSX roster.
3. **Choose or add a subject.** Subjects are scoped to the selected academic context. Open the subject's exam list.
4. **Create or open an examination.** Choose an available exam slot or configure an exam, its date and pass percentage, the COs covered, and the question structure.
5. **Map questions to COs.** Assign each configured question to one of the exam's covered COs and save the exam configuration.
6. **Enter student marks.** In the exam workspace, enter marks in the student-by-question grid. Resolve validation errors and save; the backend recalculates CO results.
7. **Review exam results and reports.** Inspect the calculated CO columns and download the exam's Excel or PDF report.
8. **Open Course OBE Analysis.** Select the subject for the same section. The course attainment inputs can be prefilled from available exam results; enter or adjust other inputs and save.
9. **Map COs to POs and PSOs.** Enter the mapping levels and save the mapping.
10. **Review and export attainment.** View the calculated PO/PSO attainment and overall values, then download the course report as Excel or PDF.

## Technology Stack

| Area | Technologies confirmed in the repository |
| --- | --- |
| Frontend | React 19, TypeScript, Vite 8, Tailwind CSS 4 |
| UI utilities | Lucide React icons; Motion is included as a frontend dependency |
| Backend | Python, FastAPI, Uvicorn |
| Persistence and schema | SQLAlchemy ORM, Alembic migrations |
| Development database | SQLite |
| Production database configuration | PostgreSQL, using `psycopg2-binary` |
| Authentication libraries | PyJWT and bcrypt are used by the backend authentication code |
| Spreadsheet support | openpyxl |
| PDF reports | ReportLab |
| Frontend tests/tooling | TypeScript compiler, Node.js test runner through `tsx` |
| Backend tests | pytest |

The browser client calls the FastAPI `/api` endpoints. Vite proxies these requests to the local backend during development; `VITE_API_BASE_URL` can configure a separate API origin for a frontend build.

## System Architecture

```mermaid
flowchart LR
    Faculty[Faculty member] --> Browser[React and TypeScript frontend]
    Browser -->|/api requests| Vite[Vite development server and proxy]
    Vite -->|HTTP| API[FastAPI application]
    Browser -. production API URL .-> API
    API --> Services[Application services and CO/PO calculation domain]
    Services --> Repositories[SQLAlchemy repositories]
    Repositories --> DB[(SQLite in development<br/>PostgreSQL in production)]
    API --> Reports[Excel and PDF report services]
    Reports --> Browser
```

In development, the frontend runs on port `3000`, while the Vite proxy forwards `/api` requests to FastAPI on `127.0.0.1:8001`. The backend exposes academic, student, subject, exam, marks, Course OBE and report routes. Services coordinate application operations, repositories access persisted records through SQLAlchemy, and the domain calculation modules implement CO and course-level PO/PSO calculations.

For production, the backend requires PostgreSQL and an Alembic-managed schema. The frontend can be built as static files; its API base URL is supplied at build time when the frontend and backend do not share an origin.

## Project Folder Structure

```text
.
├── backend/
│   ├── app/
│   │   ├── api/              # FastAPI route modules
│   │   ├── db/               # SQLAlchemy models, base and session
│   │   ├── domain/           # CO and course-level attainment calculations
│   │   ├── repositories/     # Database access
│   │   ├── schemas/          # API request and response schemas
│   │   ├── security/         # Password and token utilities
│   │   ├── seeds/            # Development database seed data
│   │   ├── services/         # Application and report services
│   │   ├── config.py         # Environment-based backend settings
│   │   └── main.py           # FastAPI application and router registration
│   ├── alembic/              # Database migration environment and versions
│   ├── tests/                # Backend tests
│   ├── alembic.ini
│   └── requirements.txt
├── docs/                     # Deployment and project documentation
├── scripts/                  # Project utility scripts
├── src/
│   ├── assets/               # AttainX and institute branding assets
│   ├── components/           # React interface components
│   ├── services/             # Frontend API clients and focused tests
│   ├── types/                 # Shared TypeScript types
│   ├── App.tsx                # Main application workflow and views
│   ├── config.ts              # Frontend API base URL
│   └── main.tsx               # Frontend entry point
├── .env.example               # Environment variable template
├── package.json               # Frontend dependencies and npm scripts
├── vite.config.ts             # Vite plugins, server and API proxy
└── README.md
```

## Installation and Setup

### Prerequisites

- Git
- Node.js 20 or newer and npm
- Python 3.11 or newer

### Clone and install

The npm development script expects a Python virtual environment at the repository root, named `.venv`.

```powershell
git clone https://github.com/dharunv1124/AttainX.git
Set-Location AttainX

py -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt

npm ci
```

### Configure a local development database

The backend defaults to development mode and SQLite, but a fresh local database also runs the development seed routine on startup. Create a root-level `.env` file with local-only seed passwords and an SQLite path relative to the backend working directory:

```dotenv
ENVIRONMENT=development
DATABASE_URL=sqlite:///./obe_db.sqlite
OBE_SEED_ADMIN_PASSWORD=<choose-a-local-password>
OBE_SEED_FACULTY_PASSWORD=<choose-a-local-password>
OBE_SEED_ADVISOR_PASSWORD=<choose-a-local-password>
OBE_SEED_HOD_PASSWORD=<choose-a-local-password>
```

Use unique local development values for the password placeholders. Do not commit `.env` or use development secrets outside a local development environment. The `.gitignore` excludes `.env` files and local database files. For local development, leave `VITE_API_BASE_URL` unset so the frontend uses Vite's `/api` proxy.

The checked-in `.env.example` contains production-oriented placeholders. Do not use it unchanged: production requires a real PostgreSQL URL, a strong non-placeholder JWT secret and the deployed frontend origin in `CORS_ORIGINS`. Never put real credentials in source control.

### Start the application

From the repository root:

```powershell
npm run dev
```

This starts both services: the frontend at `http://localhost:3000` and the backend at `http://127.0.0.1:8001`. The backend health endpoint is `http://127.0.0.1:8001/api/health`.

To start services separately, use two terminals:

```powershell
# Terminal 1
npm run dev:backend
```

```powershell
# Terminal 2
npm run dev:frontend
```

The checked-in `dev:backend` script uses a Windows virtual-environment path. On macOS or Linux, start the backend from the `backend` directory with the platform's Python executable and run `npm run dev:frontend` from the repository root.

### Production database setup

Production configuration uses PostgreSQL. Set `ENVIRONMENT=production`, `DATABASE_URL`, `JWT_SECRET_KEY` and `CORS_ORIGINS` in the backend environment, and set `VITE_API_BASE_URL` before building the frontend if it uses a separate API origin. Apply the Alembic migrations from the `backend` directory:

```powershell
Set-Location backend
..\.venv\Scripts\alembic.exe -c alembic.ini upgrade head
```

Production startup does not create database tables or seed development records; use migrations for schema changes. See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for the repository's deployment guidance.

## Screenshots

No application screenshots are currently checked into the repository. The README uses the existing AttainX logo asset; screenshots can be added here when genuine application captures are available.

## Usage Guide

1. Open the application and choose the batch, department, year, semester and section.
2. Review the section roster. Add students individually or use the roster import preview before confirming a CSV/XLSX import.
3. In **Subjects & Exams**, add or select a subject and create or open an exam.
4. Configure the exam pattern, covered COs, pass percentage and question-to-CO mappings. Save the configuration.
5. Open the exam workspace, enter marks for the listed students, and select **Save Marks & Calculate COs**. Invalid or out-of-range values must be corrected before saving.
6. Review the calculated CO results. Use **Download Excel** or **Download PDF** for an exam report.
7. Select **CO PO Attainment** to open Course OBE Analysis. Choose the subject, review exam-derived defaults, enter any remaining course attainment inputs and save.
8. Set and save the CO–PO/PSO mapping. Review the resulting PO/PSO table and overall values.
9. Use the Course OBE Analysis **Excel** or **PDF** actions to download the course report.

## Future Enhancements

The following are possible future improvements, not claims about current functionality:

- Add interactive trend dashboards comparing attainment across batches, semesters and courses.
- Add configurable report templates and institution-specific attainment policies.
- Expand automated checks and continuous integration for frontend, backend and database migrations.
- Provide additional accessibility and localization options for faculty workflows.

## Project Information

| Item | Information |
| --- | --- |
| Project name | AttainX – An Academic Attainment Management System |
| Category | Academic Management / Educational Technology |
| Domain | Outcome-Based Education (OBE) |
| Project context | Developed as an academic software project |
| Developer attribution | Not specified in the repository |

## Acknowledgement

Special thanks to Mrs. R. Indumathi, Class Advisor and IQAC Coordinator – CSE, for assigning this project and providing the opportunity to develop AttainX.

## License

No license has been specified in this repository. Until the owner provides a license, the repository's usage rights remain subject to the owner's permission.
