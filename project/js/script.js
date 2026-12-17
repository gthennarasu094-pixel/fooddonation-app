const $ = id => document.getElementById(id);

let currentUser = null;

function showMessage(message, error = false) {
    $("message").textContent = message;
    $("message").style.color = error ? "red" : "green";
}

async function api(url, method = "GET", data = null) {
    const options = {
        method,
        headers: {}
    };

    if (data) {
        options.headers["Content-Type"] = "application/json";
        options.body = JSON.stringify(data);
    }

    const response = await fetch(url, options);
    const result = await response.json();

    if (!response.ok) {
        throw new Error(result.message || "Something went wrong.");
    }

    return result;
}

function showDashboard(user) {
    currentUser = user;

    $("authSection").hidden = true;
    $("dashboard").hidden = false;
    $("logoutBtn").hidden = false;
    $("welcome").textContent = "Welcome, " + user.name;

    $("restaurantPanel").hidden = user.role !== "restaurant";
    $("adminPanel").hidden = user.role !== "admin";

    if (user.role === "ngo") {
        $("foodHeading").textContent = "Available Food Donations";
    } else if (user.role === "restaurant") {
        $("foodHeading").textContent = "My Restaurant Donations";
    } else {
        $("foodHeading").textContent = "All Food Donations";
    }

    loadDonations();
    if (user.role === "admin") loadAdmin();
}

// Register
$("registerForm").addEventListener("submit", async e => {
    e.preventDefault();

    try {
        const result = await api("/api/register", "POST", {
            name: $("regName").value,
            email: $("regEmail").value,
            password: $("regPassword").value,
            role: $("regRole").value,
            address: $("regAddress").value
        });

        showMessage(result.message + " Please login.");
        $("registerForm").reset();

    } catch (error) {
        showMessage(error.message, true);
    }
});

// Login
$("loginForm").addEventListener("submit", async e => {
    e.preventDefault();

    try {
        const result = await api("/api/login", "POST", {
            email: $("loginEmail").value,
            password: $("loginPassword").value
        });

        const user = await api("/api/me");
        showDashboard(user);
        showMessage(result.message);
        $("loginForm").reset();

    } catch (error) {
        showMessage(error.message, true);
    }
});

// Add food
$("donationForm").addEventListener("submit", async e => {
    e.preventDefault();

    try {
        const result = await api("/api/donations", "POST", {
            foodName: $("foodName").value,
            quantity: $("quantity").value,
            foodType: $("foodType").value,
            preparedAt: $("preparedAt").value,
            safeUntil: $("safeUntil").value
        });

        showMessage(result.message);
        $("donationForm").reset();
        loadDonations();

    } catch (error) {
        showMessage(error.message, true);
    }
});

// Load donations
async function loadDonations() {
    try {
        const donations = await api("/api/donations");
        const foodList = $("foodList");

        foodList.replaceChildren();

        if (donations.length === 0) {
            foodList.textContent = "No food donations available.";
            return;
        }

        donations.forEach(donation => {
            const card = document.createElement("article");
            card.className = "food-card";

            const title = document.createElement("h3");
            title.textContent = donation.foodName;

            const details = document.createElement("p");
            details.textContent =
                "Restaurant: " + donation.restaurantName;

            const quantity = document.createElement("p");
            quantity.textContent =
                "Quantity: " + donation.quantity + " meals";

            const type = document.createElement("p");
            type.textContent = "Type: " + donation.foodType;

            const deadline = document.createElement("p");
            deadline.textContent =
                "Safe until: " +
                new Date(donation.safeUntil).toLocaleString();

            const status = document.createElement("span");
            status.className = "status";
            status.textContent = donation.status;

            card.append(title, details, quantity, type, deadline, status);

            if (currentUser.role === "ngo" &&
                donation.status === "Available") {
                const requestBtn = document.createElement("button");
                requestBtn.textContent = "Request Food";
                requestBtn.addEventListener("click", () =>
                    updateDonation(
                        `/api/donations/${donation.id}/request`,
                        "POST"
                    )
                );
                card.appendChild(requestBtn);
            }

            if (currentUser.role === "restaurant" &&
                donation.status === "Requested") {
                ["Accepted", "Rejected"].forEach(statusValue => {
                    const btn = document.createElement("button");
                    btn.textContent = statusValue;

                    btn.addEventListener("click", () =>
                        updateDonation(
                            `/api/donations/${donation.id}/status`,
                            "PUT",
                            { status: statusValue }
                        )
                    );

                    card.appendChild(btn);
                });
            }

            if (currentUser.role === "restaurant" &&
                donation.status === "Accepted") {
                const completeBtn = document.createElement("button");
                completeBtn.textContent = "Mark Completed";

                completeBtn.addEventListener("click", () =>
                    updateDonation(
                        `/api/donations/${donation.id}/status`,
                        "PUT",
                        { status: "Completed" }
                    )
                );

                card.appendChild(completeBtn);
            }

            foodList.appendChild(card);
        });

    } catch (error) {
        showMessage(error.message, true);
    }
}

// Request / update donation
async function updateDonation(url, method, data = null) {
    try {
        const result = await api(url, method, data);
        showMessage(result.message);
        loadDonations();
    } catch (error) {
        showMessage(error.message, true);
    }
}

// Admin dashboard
async function loadAdmin() {
    try {
        const data = await api("/api/admin");

        $("adminInfo").textContent =
            "Registered users: " + data.users.length +
            " | Total donations: " + data.donations.length;

    } catch (error) {
        showMessage(error.message, true);
    }
}

// Logout
async function logout() {
    try {
        await api("/api/logout", "POST");
        currentUser = null;

        $("dashboard").hidden = true;
        $("authSection").hidden = false;
        $("logoutBtn").hidden = true;

        $("foodList").replaceChildren();
        showMessage("Logged out successfully.");

    } catch (error) {
        showMessage(error.message, true);
    }
}

// Restore login when page refreshes
async function checkLogin() {
    try {
        const user = await api("/api/me");
        showDashboard(user);
    } catch {
        currentUser = null;
    }
}

checkLogin();
const express = require("express");
const session = require("express-session");
const fs = require("fs");
const path = require("path");
const bcrypt = require("bcryptjs");

const app = express();
const PORT = 3000;

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use(session({
    secret: "food-donation-secret",
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true }
}));

app.use(express.static("public"));

const dataFolder = path.join(__dirname, "data");
const usersFile = path.join(dataFolder, "users.json");
const donationsFile = path.join(dataFolder, "donations.json");

if (!fs.existsSync(dataFolder)) {
    fs.mkdirSync(dataFolder);
}

function readData(file) {
    if (!fs.existsSync(file)) return [];
    return JSON.parse(fs.readFileSync(file, "utf8"));
}

function saveData(file, data) {
    fs.writeFileSync(file, JSON.stringify(data, null, 2));
}

// Register restaurant or NGO
app.post("/api/register", async (req, res) => {
    const { name, email, password, role, address } = req.body;

    if (!name || !email || !password || !address ||
        !["restaurant", "ngo"].includes(role)) {
        return res.status(400).json({ message: "Please fill all fields correctly." });
    }

    const users = readData(usersFile);

    if (users.some(u => u.email === email.toLowerCase())) {
        return res.status(400).json({ message: "Email already registered." });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const user = {
        id: Date.now().toString(),
        name,
        email: email.toLowerCase(),
        password: hashedPassword,
        role,
        address
    };

    users.push(user);
    saveData(usersFile, users);

    res.json({ message: "Registration successful!" });
});

// Login
app.post("/api/login", async (req, res) => {
    const { email, password } = req.body;

    // Demo administrator login
    if (email === "admin@food.com" && password === "admin123") {
        req.session.user = {
            id: "admin",
            name: "Administrator",
            role: "admin"
        };
        return res.json({ message: "Admin login successful!" });
    }

    const users = readData(usersFile);
    const user = users.find(u => u.email === String(email).toLowerCase());

    if (!user || !(await bcrypt.compare(password, user.password))) {
        return res.status(401).json({ message: "Invalid email or password." });
    }

    req.session.user = {
        id: user.id,
        name: user.name,
        role: user.role
    };

    res.json({ message: "Login successful!", user: req.session.user });
});

// Check login
app.get("/api/me", (req, res) => {
    if (!req.session.user) {
        return res.status(401).json({ message: "Please login." });
    }
    res.json(req.session.user);
});

// Logout
app.post("/api/logout", (req, res) => {
    req.session.destroy(() => {
        res.json({ message: "Logged out successfully." });
    });
});

// Add food donation
app.post("/api/donations", (req, res) => {
    const user = req.session.user;

    if (!user || user.role !== "restaurant") {
        return res.status(403).json({ message: "Restaurant login required." });
    }

    const { foodName, quantity, foodType, preparedAt, safeUntil } = req.body;

    if (!foodName || !quantity || Number(quantity) <= 0 ||
        !["Veg", "Non-Veg"].includes(foodType) ||
        !preparedAt || !safeUntil ||
        new Date(safeUntil) <= new Date(preparedAt)) {
        return res.status(400).json({ message: "Enter valid donation details." });
    }

    if (new Date(safeUntil) <= new Date()) {
        return res.status(400).json({ message: "Food safety deadline must be in the future." });
    }

    const donations = readData(donationsFile);

    const donation = {
        id: Date.now().toString(),
        restaurantId: user.id,
        restaurantName: user.name,
        foodName,
        quantity: Number(quantity),
        foodType,
        preparedAt,
        safeUntil,
        status: "Available",
        requestedBy: null
    };

    donations.push(donation);
    saveData(donationsFile, donations);

    res.json({ message: "Food donation added successfully!" });
});

// View available donations
app.get("/api/donations", (req, res) => {
    const user = req.session.user;

    if (!user) {
        return res.status(401).json({ message: "Please login." });
    }

    let donations = readData(donationsFile);

    // Hide unsafe or past-deadline food
    donations = donations.filter(d => {
        const safe = new Date(d.safeUntil) > new Date();
        if (!safe && d.status === "Available") {
            d.status = "Expired";
        }
        return safe || user.role === "admin";
    });

    saveData(donationsFile, readData(donationsFile).map(old => {
        const updated = donations.find(d => d.id === old.id);
        return updated || (
            old.status === "Available" && new Date(old.safeUntil) <= new Date()
                ? { ...old, status: "Expired" }
                : old
        );
    }));

    if (user.role === "restaurant") {
        donations = donations.filter(d => d.restaurantId === user.id);
    }

    res.json(donations);
});

// NGO requests food
app.post("/api/donations/:id/request", (req, res) => {
    const user = req.session.user;

    if (!user || user.role !== "ngo") {
        return res.status(403).json({ message: "NGO login required." });
    }

    const donations = readData(donationsFile);
    const donation = donations.find(d => d.id === req.params.id);

    if (!donation || donation.status !== "Available" ||
        new Date(donation.safeUntil) <= new Date()) {
        return res.status(400).json({ message: "Food is not available." });
    }

    donation.status = "Requested";
    donation.requestedBy = user.name;
    donation.requestedById = user.id;

    saveData(donationsFile, donations);
    res.json({ message: "Food request sent successfully!" });
});

// Restaurant accepts or rejects a request
app.put("/api/donations/:id/status", (req, res) => {
    const user = req.session.user;

    if (!user || !["restaurant", "admin"].includes(user.role)) {
        return res.status(403).json({ message: "Access denied." });
    }

    const { status } = req.body;
    if (!["Accepted", "Rejected", "Completed"].includes(status)) {
        return res.status(400).json({ message: "Invalid status." });
    }

    const donations = readData(donationsFile);
    const donation = donations.find(d => d.id === req.params.id);

    if (!donation) {
        return res.status(404).json({ message: "Donation not found." });
    }

    if (user.role === "restaurant" &&
        donation.restaurantId !== user.id) {
        return res.status(403).json({ message: "Not your donation." });
    }

    if (status === "Completed" && donation.status !== "Accepted") {
        return res.status(400).json({ message: "Only accepted donations can be completed." });
    }

    if (status === "Accepted" && donation.status !== "Requested") {
        return res.status(400).json({ message: "No pending request for this donation." });
    }

    if (status === "Rejected" && donation.status !== "Requested") {
        return res.status(400).json({ message: "No pending request for this donation." });
    }

    donation.status = status;
    saveData(donationsFile, donations);

    res.json({ message: "Donation status updated." });
});

// Admin: view all donations and users
app.get("/api/admin", (req, res) => {
    if (!req.session.user || req.session.user.role !== "admin") {
        return res.status(403).json({ message: "Admin access only." });
    }

    res.json({
        users: readData(usersFile).map(({ password, ...u }) => u),
        donations: readData(donationsFile)
    });
});

app.listen(PORT, () => {
    console.log(`Food Donation Portal running at http://localhost:${PORT}`);
});