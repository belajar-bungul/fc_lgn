{
	"name": "Face Login via Employee Photo",
	"version": "18.0.1.0.0",
	"category": "Authentication",
	"author": "Arga Dwiki Suwandi",
	"summary": "Login Odoo using face recognition matched with employee image",
	"depends": ["web","hr"],
	"data": [
		"views/login_inherit_views.xml",
	],
	"assets": {
	 "web.assets_frontend": [
	 	 	"auth_face_login/static/src/css/face_camera.css",
	  		"auth_face_login/static/src/js/face_login.js",
            "auth_face_login/static/src/js/face-api.min.js",
           
        ],
	},
	"installable": True,
}