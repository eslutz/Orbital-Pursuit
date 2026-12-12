param name string
param location string
param sqlHost string
param sqlDatabase string
param sqlUser string
@secure()
param sqlPassword string
param bindDomain bool
var publicHost = 'orbital.ericslutz.dev'

resource site 'Microsoft.Web/staticSites@2024-04-01' = {
  name: name
  location: location
  tags: { application: 'Orbital Pursuit', environment: 'production' }
  sku: { name: 'Free', tier: 'Free' }
  properties: {
    allowConfigFileUpdates: false
    stagingEnvironmentPolicy: 'Disabled'
  }
}

resource settings 'Microsoft.Web/staticSites/config@2024-04-01' = {
  parent: site
  name: 'appsettings'
  properties: {
    ORIGIN: 'https://${publicHost}'
    SQL_HOST: sqlHost
    SQL_DATABASE: sqlDatabase
    SQL_TENANT: tenant().tenantId
    SQL_USER: sqlUser
    SQL_PASSWORD: sqlPassword
    NODE_ENV: 'production'
  }
}

resource domain 'Microsoft.Web/staticSites/customDomains@2024-04-01' = if (bindDomain) {
  parent: site
  name: publicHost
  properties: {
    validationMethod: 'cname-delegation'
  }
}

output host string = site.properties.defaultHostname
