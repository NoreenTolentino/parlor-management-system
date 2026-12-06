# N's Parlor Management System

A complete management system for a beauty parlor and salon, built with HTML, CSS, and JavaScript. Handle appointments, the point of sale, clients, inventory, staff commissions, and daily sales in one place.

**Live Site:**

## Features

- Schedule board with one column per staff member, a live time marker, and click-to-book on any open slot
- Booking checks for business hours and prevents double booking for the same staff member
- Appointment statuses: booked, in service, completed, no-show, and cancelled
- Point of sale with services, retail products, discounts, tips, and cash, GCash, or card payments
- Loyalty points earned on every visit and redeemable at checkout
- Automatic staff commission on every sale
- Product inventory that deducts stock on sale and warns when stock runs low
- Clients, services, products, and staff management
- Dashboard with revenue, appointments, top services, staff performance, and low stock
- Sales reports with a daily revenue chart, CSV export, printable receipts, and voiding that restores stock
- Undo for every change, activity log, backup and restore, and reset to sample data
- Data saved in the browser (localStorage)

## Run locally

The app uses ES modules, so serve the folder with a static server such as the VS Code Live Server extension.

## Project structure

```
parlor-management-system/
├── index.html
├── css/style.css
└── js/
    ├── app.js
    ├── render.js
    └── store.js
```