# EduFlow ERP

Build a complete, production-ready School ERP web application with enterprise-grade architecture. The output should be a fully functional application that I can run locally and deploy directly to a VPS, Render, Railway, DigitalOcean, AWS, Azure, or Vercel.

DO NOT generate placeholder code or incomplete examples.

Generate the FULL PROJECT with all files.

==================================================

TECH STACK

==================================================

Frontend

- React 19

- TypeScript

- Vite

- Tailwind CSS

- Shadcn UI

- React Router

- TanStack Query

- React Hook Form

- Zod Validation

- Axios

Backend

- Node.js

- Express.js

- TypeScript

Database

- PostgreSQL

- Prisma ORM

Authentication

- JWT Authentication

- Refresh Tokens

- Role Based Access Control (RBAC)

Storage

- Local uploads

- Ready for AWS S3

Charts

- Recharts

PDF

- PDF Generation

- Receipt Printing

Excel

- Import

- Export

Deployment

- Docker

- Docker Compose

- Production Ready

==================================================

PROJECT STRUCTURE

==================================================

Create a professional folder structure.

client/

server/

database/

prisma/

uploads/

public/

Include

Dockerfile

docker-compose.yml

.env.example

README.md

Prisma Schema

Seed Script

==================================================

LOGIN SYSTEM

==================================================

Create login page.

Roles

Super Admin

Principal

Accountant

Teacher

Parent

Student

Each role has separate permissions.

==================================================

MAIN PRIORITY

FEE MANAGEMENT

==================================================

This is the most important module.

The software should work exactly like professional School ERP software.

Every student should have a Fee Ledger.

When searching a student using

Admission Number

Student Name

Student ID

Mobile Number

Father Name

the software should instantly display

Student Photo

Admission Number

Class

Section

Parent Details

Fee Structure

Total Fees

Paid Fees

Pending Fees

Fine

Late Fee

Discount

Scholarship

Balance

Payment History

Receipt History

==================================================

FEE STRUCTURE

==================================================

Admin should configure fees by

Academic Year

Class

Section

Fee Categories

Fee Categories

Admission Fee

Tuition Fee

Computer Fee

Sports Fee

Library Fee

Laboratory Fee

Exam Fee

Annual Fee

Transport Fee

Hostel Fee

Other Charges

Late Fee

Fine

Each category should support

Monthly

Quarterly

Half Yearly

Annual

One Time

==================================================

PAYMENT SYSTEM

==================================================

Support

Full Payment

Partial Payment

Installment Payment

Payment Methods

Cash

UPI

Card

Cheque

Bank Transfer

Generate Receipt automatically.

Receipt contains

School Logo

Receipt Number

Date

Student Details

Fee Details

Paid Amount

Balance

QR Code

Authorized Signature

Buttons

Print

Download PDF

==================================================

FEE HISTORY

==================================================

Maintain complete payment history forever.

Display

Receipt Number

Date

Payment Mode

Amount Paid

Balance

Collected By

Remarks

Search receipts.

Filter receipts.

Print receipts.

==================================================

AUTOMATIC CALCULATIONS

==================================================

Automatically calculate

Pending Amount

Late Fee

Fine

Discount

Scholarship

Total Paid

Remaining Balance

==================================================

ATTENDANCE MODULE

==================================================

Daily Attendance

Monthly Attendance

Attendance Calendar

Reports

Present

Absent

Late

Half Day

==================================================

ACADEMICS

==================================================

Subjects

Exams

Marks

Grades

Report Cards

Progress Reports

==================================================

STUDENT MANAGEMENT

==================================================

Student Profile

Photo Upload

Parent Details

Address

Emergency Contact

Documents

Admission Information

==================================================

SEARCH

==================================================

Global search available on every page.

Search by

Admission Number

Student Name

Parent Name

Phone Number

Roll Number

Student ID

Search should be instant.

==================================================

REPORTS

==================================================

Generate

Daily Collection

Monthly Collection

Yearly Collection

Pending Fees

Paid Fees

Student Ledger

Attendance Report

Academic Report

Export

Excel

PDF

CSV

==================================================

NOTIFICATIONS

==================================================

Due Fee Reminder

Birthday Reminder

Exam Reminder

Announcements

==================================================

DASHBOARD

==================================================

Modern premium dashboard.

Include

Total Students

Today's Collection

Monthly Collection

Pending Fees

Due Fees

Attendance

Recent Payments

Recent Admissions

Charts

Monthly Collection

Pending Fees

Attendance

Income Analytics

==================================================

UI DESIGN

==================================================

Create a premium ERP dashboard.

Theme

Blue

White

Emerald

Rounded cards

Glassmorphism

Dark Mode

Light Mode

Professional Sidebar

Animations

Responsive

Mobile Friendly

Desktop Friendly

Tablet Friendly

==================================================

DATABASE

==================================================

Design proper relational database.

Tables

Users

Roles

Students

Parents

Classes

Sections

AcademicYears

FeeStructures

FeeCategories

FeeAssignments

FeePayments

Receipts

Attendance

Subjects

Marks

Exams

Notifications

AuditLogs

Documents

Create Prisma models.

Create migrations.

==================================================

API

==================================================

Create REST APIs for everything.

Authentication

Students

Fees

Attendance

Academics

Dashboard

Reports

Receipts

Notifications

==================================================

VALIDATION

==================================================

Use Zod.

Validate every request.

Handle all errors properly.

==================================================

SECURITY

==================================================

Hash passwords.

JWT Authentication.

RBAC.

SQL Injection Protection.

Rate Limiting.

Helmet.

CORS.

Input Validation.

Audit Logs.

==================================================

DEPLOYMENT

==================================================

Generate

Dockerfile

docker-compose.yml

README.md

Production Build Scripts

Database Migration Scripts

Seed Script

==================================================

IMPORTANT

==================================================

Do NOT generate pseudo code.

Do NOT skip files.

Do NOT leave TODO comments.

Generate complete working code.

Create all frontend pages.

Create all backend APIs.

Create all database models.

Create all Prisma migrations.

Create seed data.

Generate reusable React components.

Use clean architecture.

Use modern coding standards.

Write production-ready code with comments where necessary.

The final project should compile successfully using:

npm install

npm run dev

and production deployment should work with Docker Compose.

The application should look like a premium commercial School ERP system similar to Fedena, Entab, or MyClassCampus, with the main focus on fast, accurate, and comprehensive fee management.

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/0c6e3d84-e0ef-465a-92c1-376f9a4aac90).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
