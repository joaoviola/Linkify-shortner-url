const adNetwork = require("./ad_network.queries");
const setting = require("./setting.queries");
const domain = require("./domain.queries");
const visit = require("./visit.queries");
const link = require("./link.queries");
const user = require("./user.queries");
const host = require("./host.queries");

module.exports = {
  adNetwork,
  domain,
  host,
  link,
  setting,
  user,
  visit
};
